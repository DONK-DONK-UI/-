export declare function cpaConfigured(): boolean;
export interface CpaOptions {
    maxTokens?: number;
    timeoutMs?: number;
    /** 覆盖默认模型（用于需要更强模型的任务）。 */
    model?: string;
    /** Private trace context; never sent to the model provider. */
    taskId?: string;
    operation?: 'naming' | 'description' | 'other';
    inputDigest?: string;
}
/**
 * 调用模型并返回正文文本。
 *
 * 失败时抛出带错误码的异常，由调用方决定是否降级。
 * 两级容错：预算不够就在同一端点上加预算重试；端点不通才换端点。
 */
export declare function cpaCall(prompt: string, options?: CpaOptions): Promise<string>;
