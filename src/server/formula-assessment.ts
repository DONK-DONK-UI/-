/** Public projection. Never expose raw supplier IDs, source text or solver amounts. */
const DIMENSIONS = new Set(['airiness','brightness','calmness','coolness','darkness','density','distance','dryness',
  'earthiness','floral','freshness','greenness','intimacy','opacity','openness','richness','sharpness','softness',
  'sweetness','tension','transparency','warmth','wetness','woodiness']);
const record = (x: unknown): Record<string, any> => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
const dims = (x: unknown): string[] => Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string' && DIMENSIONS.has(v)))] : [];
const band = (x: unknown) => ['HIGH','MEDIUM','LOW','UNKNOWN'].includes(String(x)) ? String(x) : 'UNKNOWN';
const code = (x: unknown) => typeof x === 'string' && /^M-\d{2,3}$/.test(x) ? x : undefined;
const CHECKS = new Set(['architecture_membership','total_100','nonnegative','identity_gate','hard_constraints','rounding']);
const TYPES = new Set(['FEELING_COVERAGE_GAP','FEELING_TARGET_CONFLICT','MATERIAL_PROFILE_REFERENCE_GAP','MATERIAL_LABEL_PENDING_REVIEW','POOL_EXHAUSTED_BEFORE_TARGET_COUNT','SENSORY_VECTORS_FROM_PUBLIC_REFERENCES']);
export interface SourceReference { kind: string; ref: string; dimension?: string; referenceStatus?: string }

function references(value: unknown) {
  return (Array.isArray(value) ? value : []).slice(0, 96).flatMap<SourceReference>(item => {
    const r = record(item);
    if (r.kind === 'INPUT' && typeof r.ref === 'string' && /^(PHOTO_\d{2}|DOC_\d{2}|TEXT_01|USER_EXPLICIT|USER_OVERRIDE)$/.test(r.ref)) {
      return [{ kind: 'INPUT', ref: r.ref, dimension: dims([r.dimension])[0] }];
    }
    if (r.kind === 'MATERIAL_PROFILE' && code(r.ref)) {
      return [{ kind: 'MATERIAL_PROFILE', ref: code(r.ref)!, referenceStatus: referenceStatus(r.referenceStatus) }];
    }
    return [];
  });
}
function referenceStatus(value: unknown) {
  return ['RECORDED','MISSING_REFERENCE','PENDING_VERIFICATION'].includes(String(value)) ? String(value) : 'NOT_RECORDED';
}

export function sanitizeFormulaAssessment(value: unknown) {
  const raw = record(value), numeric = record(raw.numeric), structure = record(raw.structure);
  if (raw.schemaVersion !== 'FORMULA_ASSESSMENT_V1' || raw.policyVersion !== 'STRUCTURAL_SUPPORT_V1') return undefined;
  const target = dims(structure.targetDimensions), covered = dims(structure.coveredDimensions).filter(d => target.includes(d));
  const uncovered = target.filter(d => !covered.includes(d));
  const prominent = dims(structure.prominentDimensions).filter(d => target.includes(d));
  const conflicts = (Array.isArray(raw.conflicts) ? raw.conflicts : []).slice(0, 240).flatMap((item: unknown) => {
    const r = record(item);
    return code(r.materialCode) && dims([r.dimension]).length ? [{
      materialCode: code(r.materialCode)!, dimension: r.dimension as string,
      targetBand: band(r.targetBand), observedBand: band(r.observedBand), sourceRefs: references(r.sourceRefs),
    }] : [];
  });
  const status = numeric.status === 'PASS' && Object.entries(record(numeric.checks)).some(([key,v]) => CHECKS.has(key) && v === false) ? 'FAIL'
    : ['PASS','FAIL'].includes(numeric.status) ? numeric.status as 'PASS' | 'FAIL' : 'NOT_RECORDED' as const;
  // Derive the decision from independent axes; never trust a supplied success label.
  const decision = status === 'FAIL' || !target.length || !covered.length ? 'BLOCKED'
    : status === 'NOT_RECORDED' ? 'REVIEW_REQUIRED'
    : uncovered.length || conflicts.length ? 'PARTIAL_SUPPORT'
    : (Array.isArray(raw.risks) && raw.risks.some((r: any) => ['MATERIAL_PROFILE_REFERENCE_GAP','MATERIAL_LABEL_PENDING_REVIEW'].includes(r?.type))) ? 'REVIEW_REQUIRED' : 'STRUCTURAL_SUPPORT';
  const reasonCodes = [status === 'FAIL' ? 'NUMERIC_VALIDATION_FAILED' : '',
    !target.length || !covered.length ? 'NO_SUPPORTED_TARGETS' : '',
    prominent.some(d => uncovered.includes(d)) ? 'PROMINENT_TARGET_UNCOVERED' : '',
    uncovered.length ? 'TARGET_UNCOVERED' : '', conflicts.length ? 'SELECTED_MATERIAL_CONFLICT' : '',
    Array.isArray(raw.risks) && raw.risks.some((r: any) => r?.type === 'MATERIAL_LABEL_PENDING_REVIEW') ? 'MATERIAL_LABEL_PENDING_REVIEW' : ''].filter(Boolean);
  const recheck = record(numeric.recheck);
  return {
    schemaVersion: 'FORMULA_ASSESSMENT_V1' as const, policyVersion: 'STRUCTURAL_SUPPORT_V1' as const,
    numeric: { status, scope: 'NUMERIC_AND_CONSTRAINTS' as const,
      checks: Object.fromEntries(Object.entries(record(numeric.checks)).filter(([key,v]) => CHECKS.has(key) && typeof v === 'boolean')) as Record<string, boolean>,
      ...(recheck.scope === 'STORED_NUMERIC_INTEGRITY_ONLY' ? { recheck: {
        scope: 'STORED_NUMERIC_INTEGRITY_ONLY', status: ['PASS','FAIL'].includes(recheck.status) ? String(recheck.status) : 'NOT_RECORDED',
        checks: Object.fromEntries(Object.entries(record(recheck.checks)).filter(([key,v]) => ['unique','finitePositive','totalConsistent'].includes(key) && typeof v === 'boolean')),
      } } : {}),
    },
    structure: { targetDimensions: target, coveredDimensions: covered, uncoveredDimensions: uncovered,
      prominentDimensions: prominent, uncoveredProminentDimensions: prominent.filter(d => uncovered.includes(d)),
      unknownDimensions: dims(structure.unknownDimensions).filter(d => !target.includes(d)),
      targetCount: target.length, coveredCount: covered.length, meaning: 'RECORDED_STRUCTURAL_SUPPORT_ONLY' as const },
    conflicts,
    risks: (Array.isArray(raw.risks) ? raw.risks : []).slice(0, 120).flatMap((item: unknown) => {
      const r = record(item);
      return TYPES.has(r.type) ? [{ type: String(r.type), severity: ['LOW','MEDIUM','HIGH'].includes(r.severity) ? String(r.severity) : 'MEDIUM',
        ...(typeof r.code === 'string' && /^R-\d{2,3}$/.test(r.code) ? { code: r.code } : {}),
        dimensions: dims(r.dimensions), sourceRefs: references(r.sourceRefs), referenceStatus: referenceStatus(r.referenceStatus),
        ...(r.type === 'MATERIAL_LABEL_PENDING_REVIEW' ? { adoptionStatus: 'EVIDENCE_PENDING_REVIEW', reasonCode: 'DIMENSION_SPECIFIC_SUPPORT_NOT_ESTABLISHED' } : {}) }] : [];
    }),
    physical: { status: 'NOT_VALIDATED' as const }, decision, reasonCodes,
    sensoryAchievement: 'NOT_ESTABLISHED' as const,
  };
}
export type FormulaAssessment = NonNullable<ReturnType<typeof sanitizeFormulaAssessment>>;

export function sanitizeExecutionAudit(value: unknown): Record<string, unknown> | undefined {
  const raw = record(value);
  if (raw.schemaVersion !== 'EXECUTION_AUDIT_V1') return undefined;
  const keys = ['schemaVersion','taskId','librarySnapshot','architectureRef','selectionDiagnostics','candidateAssessment',
    'selectedMaterials','architectureRisks','generatorValidation','riskConsumption','constraintLedger','materialLabelReviewSnapshot'];
  return JSON.parse(JSON.stringify(Object.fromEntries(keys.filter(key => raw[key] !== undefined).map(key => [key, raw[key]]))));
}
