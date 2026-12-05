/**
 * 确定性中文去 AI 味后处理清洗器（零外部依赖）。
 *
 * 规则提炼自开源中文人味项目 `yinfangchen/renwei`（SKILL.md & patterns.md）：
 *   1. 事实铁律：只处理纯中文展示字段，绝不改动数字、JSON 键名、ID 或用户原话引文（quote）。
 *   2. 清理高频 AI 套话、提醒式插入语与模板夸词（如「值得注意的是」「仿佛带你走进」「宛如一首诗」）。
 *   3. 柔化「并非……而是……」「不仅……而且……」「总而言之」等欧化造深度句式。
 *   4. 限制破折号 `——` 过密（单段最多保留 1 处），保持自然短句呼吸感。
 */
const PROSE_DISPLAY_KEYS = new Set([
    "tagline",
    "description",
    "summary",
    "story",
    "source",
    "translation",
]);
const PHRASE_REPLACEMENTS = [
    // 提醒读者式插入语 & 总结报幕词（patterns #2, #12）
    [/(?:值得注意|值得一提|不难发现|显而易见|由此可见|总而言之|综上所述|总的来说|整体而言|毫无疑问|事实上|换句话说)的是?[，,：:\s]*/g, ""],
    // 调香领域高频 AI 套话与模板抒情（patterns #5, #8）
    [/这款香仿佛带你走进了?/g, "这支香像"],
    [/仿佛带你走进了?/g, "像"],
    [/就像置身于/g, "像待在"],
    [/宛如一首(?:动人的|温柔的|静谧的)?诗[，,。]?/g, ""],
    [/宛如一幅(?:流动的|静谧的)?画[，,。]?/g, ""],
    [/为你开启一段[^，。！？\n]{1,12}之旅[，,。]?/g, ""],
    [/交织着([^，。！？\n]{1,14})的微妙平衡/g, "把$1揉在一起"],
    [/(?:堪称|可谓|实属)(?:一绝|典范)/g, "很耐闻"],
    [/尽显|诠释了|演绎了/g, "带着"],
    // 句式造深度柔化（patterns #4）
    [/并非([^，。！？\n]{2,18})[，,]\s*而是/g, "不是$1，更偏向"],
    [/不仅([^，。！？\n]{2,18})[，,]\s*(?:而且|更)/g, "既$1，也"],
];
/** 清洗单段中文展示文案，保留具体意象、数字与自然标点。 */
export function polishChineseProse(input) {
    if (!input || typeof input !== "string")
        return input;
    let text = input;
    for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }
    // 限制破折号 `——` 滥用：单段最多保留第 1 处，其余转为逗号或句号（patterns #23）
    let dashCount = 0;
    text = text.replace(/\s*——\s*/g, () => {
        dashCount += 1;
        return dashCount <= 1 ? "——" : "，";
    });
    // 清理替换后可能出现的多余标点或行首逗号
    return text
        .replace(/——\s*[，,]+/g, "——")
        .replace(/[，,]+\s*——/g, "——")
        .replace(/([，,]){2,}/g, "，")
        .replace(/([。！？])\s*[，,]+/g, "$1")
        .replace(/^[，,、\s]+/gm, "")
        .trim();
}
/**
 * 安全清洗 CPA 模型输出：
 * - 若输出为 JSON 对象，仅递归清洗白名单内的纯中文展示字段（绝不动 quote/数字/结构）；
 * - 若输出为纯中文文本，则直接执行去 AI 味清洗。
 */
export function polishCpaOutput(raw) {
    if (!raw || typeof raw !== "string")
        return raw;
    const trimmed = raw.trim();
    if (!trimmed)
        return raw;
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
            const parsed = JSON.parse(trimmed);
            const walk = (node) => {
                if (Array.isArray(node))
                    return node.map(walk);
                if (node && typeof node === "object") {
                    const obj = node;
                    const out = {};
                    for (const [k, v] of Object.entries(obj)) {
                        if (typeof v === "string" && PROSE_DISPLAY_KEYS.has(k)) {
                            out[k] = polishChineseProse(v);
                        }
                        else {
                            out[k] = walk(v);
                        }
                    }
                    return out;
                }
                return node;
            };
            return JSON.stringify(walk(parsed));
        }
        catch {
            // 非合法 JSON（如模型带了 markdown 包裹）时原样返回，避免破坏上游 JSON 提取逻辑
            return raw;
        }
    }
    return polishChineseProse(raw);
}
