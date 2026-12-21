/**
 * 本地模板兜底命名。基于感觉画像里的突出维度组合出一个名字。
 */
export declare function templateNames(feelingProfile: Array<{
    label: string;
    high: string[];
    low?: string[];
}>, seedText: string): string[];
export interface EmpathyContext {
    /** 若命中预制成品香，提供其公开的三阶香调（绝不含底层配比克重），让情绪回应能准确落在对应香调上。 */
    presetName?: string;
    notesPyramid?: {
        top?: string;
        heart?: string;
        base?: string;
    };
    /** 回头客记忆：上一支作品的一句精简背景（只读历史，无则省略）。 */
    previousWorkHint?: string;
}
export interface Identity {
    nameCandidates: string[];
    tagline: string;
    description: string;
    generatedBy: "model" | "template";
}
/**
 * 生成配方身份（名字候选 + 简介）。
 *
 * 模型失败时用模板兜底 —— 名字不能因为模型抖动就生成不出来。
 */
export declare function generateIdentity(feelingProfile: Array<{
    label: string;
    high: string[];
    low: string[];
}>, sourceText: string, taskId?: string, inputDigest?: string, context?: EmpathyContext): Promise<Identity>;
