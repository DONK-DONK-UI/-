/**
 * 确定性中文去 AI 味后处理清洗器（零外部依赖）。
 *
 * 规则提炼自开源中文人味项目 `yinfangchen/renwei`（SKILL.md & patterns.md）：
 *   1. 事实铁律：只处理纯中文展示字段，绝不改动数字、JSON 键名、ID 或用户原话引文（quote）。
 *   2. 清理高频 AI 套话、提醒式插入语与模板夸词（如「值得注意的是」「仿佛带你走进」「宛如一首诗」）。
 *   3. 柔化「并非……而是……」「不仅……而且……」「总而言之」等欧化造深度句式。
 *   4. 限制破折号 `——` 过密（单段最多保留 1 处），保持自然短句呼吸感。
 */
/** 清洗单段中文展示文案，保留具体意象、数字与自然标点。 */
export declare function polishChineseProse(input: string): string;
/**
 * 安全清洗 CPA 模型输出：
 * - 若输出为 JSON 对象，仅递归清洗白名单内的纯中文展示字段（绝不动 quote/数字/结构）；
 * - 若输出为纯中文文本，则直接执行去 AI 味清洗。
 */
export declare function polishCpaOutput(raw: string): string;
