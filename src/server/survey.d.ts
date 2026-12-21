export interface SurveyResponse {
    id: string;
    /** 去重指纹，sha256(ip + device)。 */
    fingerprint?: string;
    /** 提交时由 Express 可信代理链解析出的客户端 IP。 */
    ip: string;
    /** 前端生成的设备标识。 */
    device?: string;
    /** 浏览器 UA，人工核对用。 */
    userAgent?: string;
    /** 提交时间。 */
    submittedAt: string;
    /**
     * 答案本体。结构由问卷决定，这里不强制形状 ——
     * 题目会改，存原始答案比存拆开的字段更耐用。
     */
    answers: Record<string, unknown>;
}
export declare function hasAnswered(userId: string): SurveyResponse | undefined;
export declare function submitResponse(input: {
    userId: string;
    ip: string;
    answers: Record<string, unknown>;
}): {
    readonly ok: false;
    readonly duplicate: SurveyResponse;
    readonly created?: undefined;
} | {
    readonly ok: true;
    readonly created: SurveyResponse;
    readonly duplicate?: undefined;
} | {
    readonly ok: false;
    readonly error: "PERSISTENCE_UNAVAILABLE";
};
/** 全部回答，新的在前。 */
export declare function listResponses(): SurveyResponse[];
export declare function responseCount(): number;
/** 管理端用的脱敏视图 —— 不让客服看到完整 IP。 */
export declare function adminView(r: SurveyResponse): {
    id: string;
    submittedAt: string;
    ipMasked: string;
    answers: Record<string, unknown>;
};
