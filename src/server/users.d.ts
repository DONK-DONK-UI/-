export declare const SESSION_COOKIE = "sunshine_session";
/** 允许的邮箱域名（后续接邮件系统时直接复用这份白名单）。 */
export declare const ALLOWED_EMAIL_DOMAINS: string[];
export interface User {
    id: string;
    /** 对外展示的用户号，形如 SP-8F3A2C，便于客服核对。 */
    uid: string;
    username: string;
    /** 用户名小写形式，用于唯一性判断与登录查找。 */
    usernameKey: string;
    passwordSalt: string;
    passwordHash: string;
    /** 11 位中国大陆手机号（同一手机号最多注册 2 个体验账号）。 */
    phone?: string;
    email?: string;
    /**
     * 邮箱通过验证码验证的时间。
     * 只有绑定时校验通过才会写这里 —— 判断邮箱归属看这个字段，不看 email。
     */
    emailVerifiedAt?: string;
    avatar?: string;
    /** 可选生日（YYYY-MM-DD），用于前端星盘与五行气场识别。 */
    birthday?: string;
    address?: ShippingAddress;
    /** 余额，单位分。由客服确认充值后增加。 */
    balanceCents: number;
    createdAt: string;
    updatedAt: string;
}
export interface ShippingAddress {
    receiver?: string;
    phone?: string;
    detail?: string;
}
/**
 * scrypt 哈希。scrypt 是内存硬算法，比 md5/sha1 抗 GPU 爆破强得多，
 * 且是 Node 内置模块，无需引入依赖。
 */
export declare function hashPassword(password: string, salt: Buffer): string;
/** 定长比较，避免时序侧信道。 */
export declare function verifyPassword(password: string, user: User): boolean;
/** 单个手机号最多可注册的体验账号数量。 */
export declare const MAX_ACCOUNTS_PER_PHONE = 2;
/** 校验 11 位中国大陆手机号。 */
export declare function validatePhone(raw: unknown): {
    ok: boolean;
    value?: string;
    error?: string;
};
/** 昵称/用户名规则：2–20 位，支持中文、字母、数字及常见符号（_ - · .）。 */
export declare function validateUsername(raw: unknown): {
    ok: boolean;
    value?: string;
    error?: string;
};
/** 未填昵称时，根据手机号尾号生成一个温和的默认中文昵称。 */
export declare function deriveUsernameFromPhone(phone: string, taken: (name: string) => boolean): string;
export declare function validatePassword(raw: unknown): {
    ok: boolean;
    error?: string;
};
/**
 * 从邮箱推出一个展示名。
 *
 * 邮箱现在是登录凭据，但界面上（订单列表、市集卖家）需要一个短名字，
 * 直接显示完整邮箱会把用户的邮箱暴露给其他人。所以取 @ 前面那一段。
 *
 * 注意：这里**不再套用 validateUsername 的「字母开头」规则** ——
 * 邮箱前缀经常是纯数字（1762723119@qq.com），套老规则会直接注册失败。
 * 展示名不承担登录职责，宽松一点没关系。
 */
export declare function deriveUsername(email: string, taken: (name: string) => boolean): string;
/**
 * 邮箱校验：格式正确 + 域名在白名单内。
 * 现在只校验，不发送；后续接邮件服务时在这里加验证码环节。
 */
export declare function validateEmail(raw: unknown): {
    ok: boolean;
    value?: string;
    error?: string;
};
/** 校验生日：允许空串表示清空，否则必须为合法 YYYY-MM-DD。 */
export declare function validateBirthday(raw: unknown): {
    ok: boolean;
    value?: string;
    error?: string;
};
/** 获取每日注册名额上限（默认 5，可用环境变量 DAILY_REGISTER_LIMIT 覆盖）。 */
export declare function getDailyRegisterLimit(): number;
/** 统计当前东八区自然日的注册名额使用情况（数据源自 SQLite records 表 namespace='users'）。 */
export declare function getDailyRegisterQuota(): {
    dailyRegisterLimit: number;
    todayRegisteredCount: number;
    remainingRegisterQuota: number;
};
export interface RegisterInput {
    /** 登录凭据：11 位中国大陆手机号（V1.1 主流程）。 */
    phone?: unknown;
    /** 可选登录凭据：邮箱（兼容旧流程）。 */
    email?: unknown;
    /** 注册时收到的验证码（兼容旧流程）。 */
    code?: unknown;
    password?: unknown;
    passwordConfirmation?: unknown;
    /** 可选昵称（支持中文）；不填则自动生成。 */
    username?: unknown;
}
export declare function findUsersByPhone(raw: unknown): User[];
export declare function countByPhone(raw: unknown): number;
export declare function registerUser(input: RegisterInput): {
    ok: true;
    user: User;
} | {
    ok: false;
    error: string;
};
export declare function findByUsername(raw: unknown): User | undefined;
/**
 * 按邮箱查用户。邮箱是登录凭据，大小写不敏感。
 *
 * 只认已验证的邮箱（emailVerifiedAt 有值）—— 两条理由：
 *   1. 登录：未验证的邮箱不该能登进来
 *   2. 占用判断：否则有人随便填个别人的邮箱就把对方锁死了
 *
 * 注册流程里验证码校验通过后才建号，建号时即写入 emailVerifiedAt，
 * 所以新注册的账号天然满足这个条件。
 */
export declare function findByEmail(raw: unknown): User | undefined;
export declare function findById(id: string): User | undefined;
export declare function getByUid(uid: string): User | undefined;
export declare function updateUser(id: string, patch: Partial<User>): User | undefined;
export declare function adjustBalance(id: string, deltaCents: number): User | undefined;
/**
 * 扣款。余额不足时不做任何改动并返回 null —— 避免出现负数余额。
 * 调用方必须先检查返回值，再继续后续动作。
 */
export declare function adjustBalanceIfSufficient(id: string, deltaCents: number): User | null;
export declare function listUsers(): User[];
export declare function userCount(): number;
export declare function issueSession(res: {
    cookie: (name: string, value: string, opts: Record<string, unknown>) => void;
}, userId: string, secure: boolean): void;
export declare function clearSession(res: {
    clearCookie: (name: string, opts?: Record<string, unknown>) => void;
}): void;
export declare function readSession(cookieHeader: string | undefined): string | null;
