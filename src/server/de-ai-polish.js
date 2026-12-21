/**
 * 确定性中文去 AI 味后处理清洗器（零外部依赖）。
 *
 * 规则融合自三套开源中文去 AI 味参考库：
 *   - `yinfangchen/renwei`（SKILL.md & patterns.md）
 *   - `fengxingxuerong/quaiwei`（套话/连接词/结构痕迹守卫）
 *   - `pencil20388-eng/stop-slop-zh`（banned-words / banned-punctuation / banned-structures）
 * 以及阳光调香师「室内无火香薰」产品硬约束：
 *   1. 彻底清理“贴身香水”错位词（贴着皮肤、手腕、喷在、前中后调说明书式罗列）；
 *   2. 彻底清理“AI 阅读理解 / 心理咨询腔”开头（看你写、你提到、我读到了、那份克制的倔强等）；
 *   3. 清理废话连接词、机械二元对比（表面……其实、并非……而是）与鸡汤升华收尾；
 *   4. 严格执行 stop-slop-zh 禁用标点规则：清除展示文案中的破折号（——）、冒号（：/:）与双引号抒情（“”/""）；
 *   5. 事实铁律：绝不改动数字、JSON 键名、ID 或用户原话引文（quote）。
 */
import fs from "fs";
const PROSE_DISPLAY_KEYS = new Set([
    "tagline",
    "description",
    "summary",
    "story",
    "source",
    "translation",
]);
const PHRASE_REPLACEMENTS = [
    // 0. 清除任何可能透出的英文系统维度标签与来源编号（严禁露给顾客）
    [/[（(]\s*[a-z_]+\s*[:：]\s*(?:HIGH|MEDIUM|LOW|UNKNOWN)\s*[）)]/gi, ""],
    [/\b(?:TEXT|IMAGE|DOC|SRC)_\d+\s*[:：]\s*/g, ""],
    // 1. 彻底禁止并清理“贴身香水”错位词（产品是室内无火香薰，不是皮肤香水）
    [/贴着皮肤|留香贴肤|贴肤感|贴近肌肤|贴着肌肤|贴肤/g, "留在空气里"],
    [/喷在手腕|喷在衣领|喷在身上|喷在耳后|喷在颈间/g, "放在屋里"],
    [/刚喷上|喷一下|轻喷|喷洒/g, "放进房间"],
    [/手腕上?|耳后|锁骨|衣领/g, "床头或桌前"],
    [/前调[、，,\s]*中调[、，,\s]*(?:和|与)?(?:后调|尾调)依次/g, "气味"],
    [/(?:前调|中调|后调|尾调)(?:的|是|为|里|方面)?/g, ""],
    // 1.5 打掉新旧模板口头禅、扩大禁用套话黑名单与游客宣传腔
    [/屋里(?:这时)?最忌讳(?:再摆)?/g, "这时候屋里不太适合"],
    [/最忌讳/g, "不太适合"],
    [/最怕甜得发腻|最怕甜腻发闷/g, "受不了太冲的甜味"],
    [/[，,]?\s*不抢戏/g, ""],
    [/空气(?:是|会)?(?:透亮|清亮)(?:的|一些|些)?/g, "屋里舒服些"],
    [/摆在桌边|摆桌边/g, "放在屋里"],
    [/恰到好处(?:地|的)?/g, "刚好"],
    [/仿佛|宛如/g, "像"],
    [/一丝|一抹/g, "一点"],
    [/交织着?|交织/g, "混着"],
    [/治愈(?:感|系|人心|满满)?/g, "放松"],
    [/温柔地/g, "轻轻"],
    [/陪你(?:度过|走完|一起)?/g, "让你"],
    [/十三朝古都|大唐盛世|大唐不夜城|兵马俑|网红打卡/g, ""],
    // 2. 清理“AI 阅读理解 / 心理咨询腔”开头与复读题干（renwei #25/#29 + quaiwei）
    [/^(?:看你写|你看你写|你写下|你写着|你提到|你说|读完你写|听你说|从你写下的)[^，。！？\n]{0,22}[，,：:]\s*/g, ""],
    [/(?:，|,)?\s*(?:我读到了|我记住了|我记住的是|我能感受到|我完全理解|我能体会)(?:你的|您的)?[^，。！？\n]{0,16}[，,。]?/g, "。"],
    [/那份(?:克制的|隐忍的|安静的|淡淡的|微妙的)?(?:倔强|温柔|疲惫|留白|松弛|笃定|清醒)[，,]?\s*(?:我读到了)?/g, ""],
    // 3. stop-slop-zh 废话连接词 / AI 信号词 / 总结套话 / 伪口语
    [/(?:说白了|本质上|换句话说|不可否认|综上所述|总的来说|总而言之|一言以蔽之|值得注意的是|值得一提的是|不难发现|不难看出|显而易见|由此可见|毋庸置疑|众所周知|毫无疑问|事实上|实际上|需要指出的是|那么问题来了|让我们来看看|接下来让我们)[，,：:\s]*/g, ""],
    [/(?:首先|其次|再次|最后|一方面|另一方面)[，,：:\s]+/g, ""],
    [/(?:在当今|在这个)[^，。！？\n]{1,10}的时代[，,]?\s*/g, ""],
    [/随着[^，。！？\n]{2,14}的不断(?:发展|进步|提升)[，,]?\s*/g, ""],
    // 4. 调香领域高频 AI 套话与模板抒情（renwei #5/#8 + quaiwei）
    [/这款香仿佛带你走进了?/g, "这支香像"],
    [/仿佛带你走进了?/g, "像"],
    [/就像置身于/g, "像待在"],
    [/宛如一首(?:动人的|温柔的|静谧的)?诗[，,。]?/g, ""],
    [/宛如一幅(?:流动的|静谧的)?画[，,。]?/g, ""],
    [/为你开启一段[^，。！？\n]{1,12}之旅[，,。]?/g, ""],
    [/交织着([^，。！？\n]{1,14})的微妙平衡/g, "把$1揉在一起"],
    [/(?:氛围感直接?拉满|治愈满满|诚意满满|仪式感拉满)/g, "让人松一口气"],
    [/(?:堪称|可谓|实属)(?:一绝|典范)/g, "很耐闻"],
    [/尽显|诠释了|演绎了|彰显了?/g, "带着"],
    // 5. 机械二元对比造深度拦截（renwei #4）
    [/(?:表面上?|看起来|乍一看)(?:看起来)?(?:是|像|只是)?[^，。！？\n]{2,22}[，,]\s*(?:但?其实|内心真正|心底真正|真正)/g, ""],
    [/并非([^，。！？\n]{2,18})[，,]\s*而是/g, "不是$1，更偏向"],
    [/不仅([^，。！？\n]{2,18})[，,]\s*(?:而且|更)/g, "既$1，也"],
    [/与其说([^，。！？\n]{2,18})[，,]\s*不如说/g, "更像"],
    [/([^，。！？\n]{2,16})的背后[，,]\s*是/g, "$1里藏着"],
    // 6. 结尾强行升华鸡汤金句清理（renwei #18 + stop-slop-zh）
    [/[，,。]?\s*(?:刚好留住|陪你走完|陪你度过|人生依旧|愿你|愿我们都能|未来可期|一点点把你放回自己|让你知道今晚已经慢下来)[^。！？\n]{0,26}[。！？]?$/g, "。"],
];
/** 清洗单段中文展示文案，保留具体意象、书名号、数字与自然短句节奏。 */
export function polishChineseProse(input) {
    if (!input || typeof input !== "string")
        return input;
    let text = input;
    for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }
    // stop-slop-zh 禁用标点硬约束：清除破折号（——）、冒号（：/:）与双引号抒情（“”/""）
    text = text
        .replace(/\s*——\s*/g, "，")
        .replace(/[：:]/g, "，")
        .replace(/[“”"]/g, "");
    // 清理替换后可能出现的多余标点、连续句号或行首逗号
    return text
        .replace(/([，,]){2,}/g, "，")
        .replace(/([。！？]){2,}/g, "$1")
        .replace(/([。！？])\s*[，,]+/g, "$1")
        .replace(/[，,]+\s*([。！？])/g, "$1")
        .replace(/^[，,、。\s]+/gm, "")
        .trim();
}
function logLocalDeAiTrace(before, after) {
    const tracePath = process.env.SUNSHINE_DEAI_LOG_FILE?.trim();
    if (!tracePath || process.env.NODE_ENV === "production")
        return;
    try {
        fs.appendFileSync(tracePath, `${JSON.stringify({ ts: new Date().toISOString(), before, after })}\n`, "utf-8");
    }
    catch {
        /* 仅本地调试记录，失败静默忽略 */
    }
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
            const polished = JSON.stringify(walk(parsed));
            logLocalDeAiTrace(trimmed, polished);
            return polished;
        }
        catch {
            // 非合法 JSON（如模型带了 markdown 包裹）时原样返回，避免破坏上游 JSON 提取逻辑
            return raw;
        }
    }
    const polished = polishChineseProse(raw);
    logLocalDeAiTrace(raw, polished);
    return polished;
}
