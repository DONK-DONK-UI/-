export interface Interpretation {
    /** 从内容里读到的感受 —— 与后台筛料用的是同一份结果。 */
    feelings: string[];
    /** 用户原话里最能说明问题的一段，作引文用。 */
    quote: string;
    /** 这些感受从哪里读出来的。 */
    source: string;
    /** 这些感受如何成为气味。 */
    translation: string;
    generatedBy: "model" | "template";
}
type Profile = Array<{
    label: string;
    high: string[];
    low: string[];
    intensity?: number;
}>;
/**
 * 取感受标签。
 *
 * 顺序按 feelingProfile 的分组顺序（清透感 → 情绪感），组内按 pipeline
 * 给的顺序，所以同一段输入每次得到的标签顺序一致 —— 重新打开作品时
 * 展示内容不会变。
 */
export declare function deriveFeelings(profile: Profile | undefined): string[];
/**
 * 用户自己写的那部分内容（去掉我们拼进去的线索行与附件行）。
 */
export declare function ownText(sourceText: string): string;
/**
 * 从用户原文里挑一句当引文。
 *
 * 优先取含标点断句的第一段；没有标点就整段截断。
 * 只做截断，不改写 —— 引文必须是用户真写过的话。
 *
 * 要跳过线索行与附件行：这两类是我们自己拼进 text 的（「心情：松弛」
 * 「附件：a.jpg」），拿它们当引文会让人以为是用户写的话。
 */
export declare function pickQuote(sourceText: string): string;
export interface InterpretationContext {
    presetName?: string;
    notesPyramid?: {
        top?: string;
        heart?: string;
        base?: string;
    };
    previousWorkHint?: string;
    observations?: string[];
}
/**
 * 从磁盘还原解读字段。
 *
 * orders.ts / assets.ts 都要用 —— 缺了它，服务重启后老作品会丢掉
 * 「为什么是这个气味」整块内容（normalize 只搬它认识的字段）。
 */
export declare function normalizeInterpretation(value: unknown): Interpretation | undefined;
/**
 * 组装解读。
 *
 * 模型不可用时（网络、超时、格式错）全程走模板，流程不中断。
 * 无论走哪条路，feelings 都一样 —— 它从来不是模型给的。
 */
export declare function buildInterpretation(profile: Profile | undefined, sourceText: string, materialCount: number, groundedEvidence?: Array<{
    dimension?: string;
    sourceId?: string;
    observation?: string;
}>, options?: {
    taskId?: string;
    inputDigest?: string;
    presetName?: string;
    notesPyramid?: {
        top?: string;
        heart?: string;
        base?: string;
    };
    previousWorkHint?: string;
}): Promise<Interpretation>;
export {};
