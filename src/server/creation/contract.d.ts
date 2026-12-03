/** SUNSHINE 创作领域唯一 24D 输入契约；与 pipeline/run.py 的 DIMENSIONS 保持严格同步。 */
export declare const FEELING_DIMENSIONS: readonly ["airiness", "brightness", "calmness", "coolness", "darkness", "density", "distance", "dryness", "earthiness", "floral", "freshness", "greenness", "intimacy", "opacity", "openness", "richness", "sharpness", "softness", "sweetness", "tension", "transparency", "warmth", "wetness", "woodiness"];
export type FeelingDimension = typeof FEELING_DIMENSIONS[number];
export type FeelingBand = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
export type FeelingOrigin = 'MODEL_INFERRED' | 'USER_EXPLICIT' | 'USER_OVERRIDE' | 'UNKNOWN';
export type SourceKind = 'TEXT' | 'PHOTO' | 'DOCUMENT';
export interface InputSource {
    sourceId: string;
    kind: SourceKind;
    name?: string;
}
export interface FeelingEvidence {
    dimension: FeelingDimension;
    band: FeelingBand;
    sourceId: string;
    observation: string;
    evidenceType: 'MODEL_OBSERVATION' | 'TEXT_EXCERPT' | 'USER_SETTING';
    basisType?: 'VISIBLE_FEATURE' | 'SOURCE_STATEMENT';
    mappingType?: 'CROSS_MODAL_INFERENCE' | 'DIRECT_SENSORY_STATEMENT';
    translationRationale?: string;
    inferredBand?: FeelingBand;
    effectiveOrigin?: FeelingOrigin;
    scope?: 'MODEL_INFERENCE' | 'EFFECTIVE_SETTING';
    /** Internal proof that a model LOW passed the Python positive-cue policy. */
    lowSupportPolicy?: string;
}
export declare function parseUserFeeling(value: unknown, label: string): Record<string, FeelingBand>;
/** 不依赖客户端信任；对用户展示的证据仅允许引用本次输入出现的来源 ID。 */
export declare function safePublicEvidence(raw: unknown, sourceIds: ReadonlySet<string>): FeelingEvidence[];
