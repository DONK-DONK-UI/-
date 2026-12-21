/** Shared SQLite rate buckets cover the API and workers on the same host. */
import type { Request, Response, NextFunction } from 'express';
export declare class ModelLimitError extends Error {
    readonly code: string;
    readonly seconds: number;
    constructor(code: string, seconds: number, message: string);
    respond(res: Response): Response<any, Record<string, any>>;
}
export declare function reserveModelCall(kind: 'preview' | 'creation', userId: string): void;
export declare function previewLimit(_req: Request, res: Response, next: NextFunction): void;
export declare function loginLimit(req: Request, res: Response, next: NextFunction): void;
/** Registration and account-binding code delivery limits share host-wide buckets. */
export declare function emailCodeLimit(req: Request, res: Response, next: NextFunction): void;
/** 数字研究凭证不构成实体安全/可制作许可。生产默认关闭。 */
export declare function physicalDeliveryAllowed(boundary: unknown): boolean;
