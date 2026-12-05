/**
 * 账号路由。
 *
 * 注册只要用户名 + 密码；邮箱在「我的」里可选绑定，只允许 QQ / 163 / Gmail。
 * 会话用 httpOnly cookie，前端拿不到令牌本体。
 */
import type { Express, NextFunction, Request, Response } from "express";
import { adjustBalance, type User } from "./users.js";
/** 对外暴露的用户信息 —— 绝不包含 salt / hash。 */
export declare function publicUser(user: User): {
    id: string;
    uid: string;
    username: string;
    email: string | null;
    /** 邮箱是否已通过验证码验证。前端据此显示「已验证」标记。 */
    emailVerified: boolean;
    avatar: string | null;
    birthday: string | null;
    address: import("./users.js").ShippingAddress | null;
    balanceCents: number;
    balance: string;
    createdAt: string;
};
/**
 * 从 cookie 解析当前用户。挂到 res.locals 上供后续中间件使用。
 */
export declare function attachUser(req: Request, res: Response, next: NextFunction): void;
/** 要求已登录。 */
export declare function requireUser(req: Request, res: Response, next: NextFunction): void;
export declare function currentUser(res: Response): User;
export declare function registerAuthRoutes(app: Express): void;
export { adjustBalance };
