/** SUNSHINE 创作领域唯一 24D 输入契约；与 pipeline/run.py 的 DIMENSIONS 保持严格同步。 */
export const FEELING_DIMENSIONS = [
    'airiness', 'brightness', 'calmness', 'coolness', 'darkness', 'density',
    'distance', 'dryness', 'earthiness', 'floral', 'freshness', 'greenness',
    'intimacy', 'opacity', 'openness', 'richness', 'sharpness', 'softness',
    'sweetness', 'tension', 'transparency', 'warmth', 'wetness', 'woodiness',
];
const DIMS = new Set(FEELING_DIMENSIONS);
const BANDS = new Set(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);
export function parseUserFeeling(value, label) {
    if (value == null)
        return {};
    if (typeof value !== 'object' || Array.isArray(value))
        throw new Error(`${label}_INVALID`);
    const result = {};
    for (const [dim, raw] of Object.entries(value)) {
        if (!DIMS.has(dim))
            throw new Error(`${label}_DIMENSION_INVALID`);
        if (typeof raw !== 'string' || !BANDS.has(raw.toUpperCase()))
            throw new Error(`${label}_BAND_INVALID`);
        result[dim] = raw.toUpperCase();
    }
    return result;
}
/** 不依赖客户端信任；对用户展示的证据仅允许引用本次输入出现的来源 ID。 */
export function safePublicEvidence(raw, sourceIds) {
    if (!Array.isArray(raw))
        return [];
    return raw.slice(0, 48).flatMap((entry) => {
        if (!entry || typeof entry !== 'object')
            return [];
        const e = entry;
        const validSource = typeof e.sourceId === 'string' && (sourceIds.has(e.sourceId)
            || (e.evidenceType === 'USER_SETTING' && ['USER_EXPLICIT', 'USER_OVERRIDE'].includes(e.sourceId)));
        const validEvidence = e.evidenceType === 'USER_SETTING'
            || (e.evidenceType === 'MODEL_OBSERVATION' && e.basisType === 'VISIBLE_FEATURE'
                && e.mappingType === 'CROSS_MODAL_INFERENCE'
                && typeof e.translationRationale === 'string' && e.translationRationale.length > 0
                && e.translationRationale.length <= 320)
            || (e.evidenceType === 'TEXT_EXCERPT' && e.basisType === 'SOURCE_STATEMENT'
                && (e.mappingType === 'CROSS_MODAL_INFERENCE' || e.mappingType === 'DIRECT_SENSORY_STATEMENT')
                && typeof e.translationRationale === 'string' && e.translationRationale.length > 0
                && e.translationRationale.length <= 320);
        const validBand = typeof e.band === 'string' && BANDS.has(e.band);
        const modelBand = e.scope === 'MODEL_INFERENCE'
            && typeof e.inferredBand === 'string' && BANDS.has(e.inferredBand)
            ? e.inferredBand : e.band;
        const modelLowNeedsProof = modelBand === 'LOW' && typeof e.sourceId === 'string' && e.sourceId.startsWith('PHOTO_')
            && e.evidenceType === 'MODEL_OBSERVATION';
        if (!(typeof e.dimension === 'string' && DIMS.has(e.dimension)
            && validBand && validSource && validEvidence
            && typeof e.observation === 'string' && e.observation.length > 0 && e.observation.length <= 200
            && (e.evidenceType === 'MODEL_OBSERVATION' || e.evidenceType === 'TEXT_EXCERPT' || e.evidenceType === 'USER_SETTING')
            && (!modelLowNeedsProof || e.lowSupportPolicy === 'LOW_POSITIVE_CUE_V2')))
            return [];
        return [{
                dimension: e.dimension,
                band: e.band,
                sourceId: e.sourceId,
                observation: e.observation,
                evidenceType: e.evidenceType,
                ...(typeof e.basisType === 'string' ? { basisType: e.basisType } : {}),
                ...(typeof e.mappingType === 'string' ? { mappingType: e.mappingType } : {}),
                ...(typeof e.translationRationale === 'string' ? { translationRationale: e.translationRationale } : {}),
                ...(typeof e.inferredBand === 'string' && BANDS.has(e.inferredBand) ? { inferredBand: e.inferredBand } : {}),
                ...(typeof e.effectiveOrigin === 'string' ? { effectiveOrigin: e.effectiveOrigin } : {}),
                ...(e.scope === 'MODEL_INFERENCE' || e.scope === 'EFFECTIVE_SETTING' ? { scope: e.scope } : {}),
            }];
    });
}
