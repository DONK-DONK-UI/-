/**
 * 本地模板兜底命名。基于感觉画像里的突出维度组合出一个名字。
 */
export declare function templateNames(feelingProfile: Array<{
    label: string;
    high: string[];
    low?: string[];
}>, seedText: string): string[];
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
}>, sourceText: string, taskId?: string, inputDigest?: string): Promise<Identity>;
