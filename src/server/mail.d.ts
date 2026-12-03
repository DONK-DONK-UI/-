export declare function mailConfigured(): boolean;
export interface SendResult {
    ok: boolean;
    /** 失败原因，可以直接给用户看。 */
    reason?: string;
    /** 技术细节，只进日志。 */
    detail?: string;
    /** 服务端返回的 messageId，便于向阿里云查投递状态。 */
    messageId?: string;
}
/**
 * 收信人脱敏，用于日志 —— 不要把完整邮箱写进日志。
 *   zhangsan@qq.com → z***n@qq.com
 */
export declare function maskEmail(email: string): string;
export declare function sendMail(opts: {
    to: string;
    subject: string;
    text: string;
}): Promise<SendResult>;
/** 验证码邮件的正文（绑定邮箱）。 */
export declare function verificationBody(code: string, minutes: number): string;
/** 注册验证码邮件。 */
export declare function registrationBody(code: string, minutes: number): string;
/** 启动时自检，把配置问题早暴露出来。 */
export declare function verifyMailConnection(): Promise<SendResult>;
