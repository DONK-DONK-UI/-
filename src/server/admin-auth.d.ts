import type { Express, NextFunction, Request, Response } from "express";
export declare function requireAdmin(req: Request, res: Response, next: NextFunction): void | Response<any, Record<string, any>>;
export declare function registerAdminAuthRoutes(app: Express): void;
