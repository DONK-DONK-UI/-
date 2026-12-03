export interface IssueResult {
    ok: boolean;
    code?: string;
    error?: string;
    /** 还要等多少秒才能重发。 */
    retryAfter?: number;
}
/** 发码前的限流检查。 */
export declare function checkRateLimit(email: string): {
    ok: boolean;
    retryAfter?: number;
    error?: string;
};
/** 生成并记住一个验证码。调用方负责把它发出去。 */
export declare function issueCode(email: string, userId: string): IssueResult;
export type VerifyResult = {
    ok: true;
} | {
    ok: false;
    error: string;
};
/**
 * 校验验证码。
 *
 * 校验成功即删除 —— 一个码只能用一次。
 */
export declare function verifyCode(email: string, userId: string, input: string): VerifyResult;
/** 清掉过期的，防止内存慢慢涨。 */
export declare function sweepExpired(): void;
/** 仅供测试与运维查看。 */
export declare function codeCount(): number;
