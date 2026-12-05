import type { Express } from "express";
type Band = "HIGH" | "MEDIUM" | "LOW";
type ConfirmRule = "all" | "owner";
interface Contribution {
    text: string;
    /** 维度 → 想要的档位（可选，最多 6 个） */
    dims: Record<string, Band>;
    at: string;
}
interface Participant {
    userId: string;
    name: string;
    relation?: string;
    isOwner?: boolean;
    joinedAt: string;
    contribution?: Contribution;
    /** 已确认的版本号 */
    confirmedVersion?: number;
}
export interface SharedProject {
    id: string;
    inviteToken: string;
    title: string;
    theme: string;
    emotion?: string;
    experience?: string;
    ownerId: string;
    confirmRule: ConfirmRule;
    participants: Participant[];
    status: "collecting" | "drafted" | "confirmed";
    /** 第几次生成（每次下单 +1） */
    version: number;
    orderId?: string;
    versions: Array<{
        v: number;
        orderId: string;
        at: string;
        contributors: number;
    }>;
    confirmedAt?: string;
    createdAt: string;
    updatedAt: string;
    log: Array<{
        at: string;
        text: string;
    }>;
}
/**
 * 合成一份调香载荷：共同主题 + 每位参与者的线索（标注是谁），
 * 显式设定只取多数一致的方向（至少 2 人、且过半），最多 8 个。
 */
export declare function composeShared(p: SharedProject): {
    text: string;
    feelingExplicit: Record<string, Band>;
};
export declare function sharedProjectsOf(userId: string): SharedProject[];
export declare function registerSharedRoutes(app: Express): void;
export {};
