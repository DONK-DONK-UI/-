export interface PipelineError {
    ok: false;
    op?: string;
    error: string;
    stderr?: string;
}
export type PipelineResponse = Record<string, unknown> & {
    ok: boolean;
};
/**
 * 调用 Python 链路。永远 resolve —— 失败时返回 { ok:false, error }，
 * 由路由层决定 HTTP 状态码，避免未捕获异常打挂请求。
 */
export declare function runPipeline(payload: Record<string, unknown>): Promise<PipelineResponse>;
/** 便捷封装：文字 → 感觉 → 原料 → 架构 → 配方。 */
export declare function runFullPipeline(text: string, options?: Record<string, unknown>): Promise<PipelineResponse>;
/** 自检：确认各 Python 模块可加载。 */
export declare function checkPipelineHealth(): Promise<PipelineResponse>;
