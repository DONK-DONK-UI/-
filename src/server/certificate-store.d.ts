import { type FormulaAssessment } from './formula-assessment.js';
/** 对外可见部分。 */
export interface CertificatePublic {
    certificateId: string;
    displayCode: string;
    /**
     * 版本号（内容哈希）。同一段感觉得到同一版本号 —— 它标识「这一款气味」，
     * 可用于验证配方是否可复现。多次签发共享同一 editionId。
     */
    editionId?: string;
    /** 同版本内的流水号。每次签发递增，保证每一份凭证唯一。 */
    serial?: number;
    formulaFingerprint: string;
    architectureRef: string;
    inputType: string;
    inputText: string;
    feelingProfile: Array<{
        label: string;
        high: string[];
        low: string[];
        intensity: number;
    }>;
    structureSummary: Record<string, number>;
    dimensionCoverage: {
        target_count?: number;
        covered_count?: number;
        coverage_ratio?: number;
        uncovered_dimensions?: string[];
    };
    formulaAssessment?: FormulaAssessment;
    materialCount: number;
    /** 与实际进入匹配器的 24 维数据一字不差；旧作品字段可能缺失。 */
    feeling24D?: Record<string, "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN">;
    /** 用户显式和覆盖的来源权重，与用于选料的有效向量对应。 */
    inferredFeeling24D?: Record<string, "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN">;
    feelingOrigins?: Record<string, string>;
    dimensionEvidence?: Array<{
        dimension: string;
        band: string;
        sourceId: string;
        observation: string;
        evidenceType: "MODEL_OBSERVATION" | "TEXT_EXCERPT" | "USER_SETTING";
        basisType?: "VISIBLE_FEATURE" | "SOURCE_STATEMENT";
        mappingType?: "CROSS_MODAL_INFERENCE" | "DIRECT_SENSORY_STATEMENT";
        translationRationale?: string;
        inferredBand?: string;
        effectiveOrigin?: string;
        scope?: string;
    }>;
    inferredDimensionEvidence?: Array<Record<string, unknown>>;
    sourceManifest?: Array<{
        sourceId: string;
        variant: string;
        size: number;
        sha256: string;
    }>;
    /** 公开版只有编号与真实结构角色，不含原料身份、供应商或精确占比。 */
    materialRoles?: Array<{
        code: string;
        role: string;
        participation: string;
        supportsDimensions: string[];
        basisStatus: "DESIGN_HYPOTHESIS";
    }>;
    evidenceStatus?: string;
    understandingVersion?: string;
    /** 只记录来源标识与文件名，不落盘原图的 base64。 */
    inputSources?: Array<{
        sourceId: string;
        kind: "TEXT" | "PHOTO" | "DOCUMENT";
        name?: string;
    }>;
    issuedAt: string;
    status: string;
    disclosure: {
        formulaVisible: boolean;
        materialsVisible: boolean;
        percentagesVisible: boolean;
        statement: string;
    };
    boundary: {
        libraryMode?: 'demo';
        productionEligible: boolean;
        safetyStatus: string;
        supplierResolution: string;
        physicalValidation: string;
        architectureStatus: string;
    };
}
/** 服务端封存部分。绝不进入对外响应。 */
export interface CertificateSealed {
    /** 完整配方原料与比例。 */
    ingredients: Array<{
        materialId: string;
        name: string;
        percentage: number;
        role?: string;
    }>;
    totalPercentage: number;
    /** 供预售下单时构造交付快照。 */
    designIntent: string;
    diffuser_readiness?: DemoDiffuserReadiness;
}
type DemoDiffuserReadiness = {
    status: 'demo_only';
    batch_guides: [];
};
export declare function readDemoDiffuserReadiness(value: unknown): DemoDiffuserReadiness | undefined;
export interface CertificateRecord {
    certificate: CertificatePublic;
    sealed: CertificateSealed;
    generationTrace?: Record<string, unknown>;
    executionAudit?: Record<string, unknown>;
}
/** Shared payment/delivery gate, including migrated historical certificates. */
export declare function certificateDeliveryIssue(certificateId?: string, expectedFingerprint?: string): string | null;
/** 保存一份凭证。配方进入 sealed 字段，永不随 publicRecord 返回。 */
export declare function saveCertificate(certificate: CertificatePublic, sealed: CertificateSealed, generationTrace?: Record<string, unknown>, executionAudit?: Record<string, unknown>): CertificatePublic;
/**
 * 取对外视图 —— 只返回凭证本身，不含 sealed。
 * 所有对外接口都必须走这个函数。
 */
export declare function publicRecord(certificateId: string): CertificatePublic | undefined;
/**
 * 取封存配方 —— 仅供服务端内部（下单时构造交付快照、管理端复核）使用。
 * 不要把这个返回值直接放进任何 res.json()。
 */
export declare function sealedRecord(certificateId: string): CertificateSealed | undefined;
/** Internal server-side provenance only; never included by publicRecord/listCertificates. */
export declare function getGenerationTrace(certificateId: string): Record<string, unknown> | undefined;
/** Private stage evidence. Public readers receive formulaAssessment only. */
export declare function getExecutionAudit(certificateId: string): Record<string, unknown> | undefined;
export declare function listCertificates(): CertificatePublic[];
export declare function certificateCount(): number;
export {};
