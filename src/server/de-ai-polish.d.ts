/** 清洗单段中文展示文案，保留具体意象、书名号、数字与自然短句节奏。 */
export declare function polishChineseProse(input: string): string;
/**
 * 安全清洗 CPA 模型输出：
 * - 若输出为 JSON 对象，仅递归清洗白名单内的纯中文展示字段（绝不动 quote/数字/结构）；
 * - 若输出为纯中文文本，则直接执行去 AI 味清洗。
 */
export declare function polishCpaOutput(raw: string): string;
