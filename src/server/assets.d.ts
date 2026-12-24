import type { Interpretation } from "./interpretation.js";
/** 预设封面（客户端可自选，也可自己上传）。 */
export declare const PRESET_COVERS: string[];
export interface FormulaAsset {
    id: string;
    /** 唯一名字，全局不重复。 */
    name: string;
    /** 名字的归一化形式，用于查重。 */
    nameKey: string;
    /** 感觉简介，由画像生成，不可编辑。 */
    cardTone?: string;
    tagline: string;
    /** 更长的一段描述，展示在详情页。 */
    description: string;
    /** 关联的凭证编号 —— 资产的身份来源。 */
    certificateId: string;
    /** 配方指纹，用于证明唯一性。 */
    fingerprint: string;
    /** 封面：预设路径或上传后的路径。 */
    cover: string;
    /** 持有者。 */
    ownerId: string;
    /** 原始创作者，不随资产转让变更；缺失表示历史记录来源未核实。 */
    creatorId?: string;
    /** 感觉画像快照，详情页展示用。 */
    feelingProfile: Array<{
        label: string;
        high: string[];
        low: string[];
        intensity: number;
    }>;
    /**
     * 「为什么是这个气味」三件套 —— 下单时冻结，交付时原样搬过来。
     * 有它，重新打开作品才能看到和付款当时一模一样的解释。
     */
    interpretation?: Interpretation;
    /** 用户下单时写的内容，作品页的「创作素材」直接展示这一份。 */
    sourceText?: string;
    /** 当前挂单 id（若在售）。 */
    listingId: string | null;
    /** 上架时卖家写的备注。 */
    note?: string;
    createdAt: string;
    updatedAt: string;
}
/**
 * 在候选名里挑一个尚未被使用的；都被占用则加序号。
 * 序号上限后追加短哈希，保证一定能落到唯一值。
 */
export declare function claimName(candidates: string[]): {
    name: string;
    nameKey: string;
};
export declare function isNameTaken(name: string): boolean;
export interface CreateAssetInput {
    ownerId: string;
    certificateId: string;
    fingerprint: string;
    nameCandidates: string[];
    cardTone?: string;
    tagline: string;
    description: string;
    feelingProfile: FormulaAsset["feelingProfile"];
    /** 「为什么是这个气味」三件套，随订单一起带过来。 */
    interpretation?: FormulaAsset["interpretation"];
    /** 用户原始输入，作品页展示。 */
    sourceText?: string;
    cover?: string;
}
export declare function createAsset(input: CreateAssetInput): FormulaAsset;
export declare function getAsset(id: string): FormulaAsset | undefined;
export declare function assetsByOwner(ownerId: string): FormulaAsset[];
export declare function assetByCertificate(certificateId: string): FormulaAsset | undefined;
export declare function updateAsset(id: string, patch: Partial<FormulaAsset>): FormulaAsset | undefined;
/** 转移所有权（交易成交时调用）。 */
export declare function transferAsset(id: string, toOwnerId: string): FormulaAsset | undefined;
export declare function listAssets(): FormulaAsset[];
export declare function assetCount(): number;
export declare function usedNameCount(): number;
export declare function showcasePath(id: string): string | null;
export declare function setShowcase(id: string, userId: string, enabled: boolean): {
    path: string | null;
} | undefined;
export declare function readShowcase(token: string): {
    name: string;
    tagline: string;
    description: string;
    cardTone: string | undefined;
} | undefined;
