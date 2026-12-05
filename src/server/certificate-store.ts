/**
 * 气味凭证存储。
 *
 * 产品约定：客户看不到配方。因此这里把同一份记录拆成两个视图：
 *
 *   publicRecord(cert)  → 凭证 + 气味画像，可以给客户，也可以给前端缓存
 *   sealedRecord(cert)  → 完整配方，只在服务端使用（下单时生成交付快照）
 *
 * 两者存在同一个文件的不同字段里，公开视图的构造函数**从不读取 sealed 字段**，
 * 这样调用方无法因为疏忽而把配方带上对外响应。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { sanitizeFormulaAssessment, sanitizeExecutionAudit, type FormulaAssessment } from './formula-assessment.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_FILE = process.env.CERTIFICATE_FILE?.trim()
  || path.join(__dirname, "..", "data", "scent-certificates.json");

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
  feelingProfile: Array<{ label: string; high: string[]; low: string[]; intensity: number }>;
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
  sourceManifest?: Array<{ sourceId: string; variant: string; size: number; sha256: string }>;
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
  inputSources?: Array<{ sourceId: string; kind: "TEXT" | "PHOTO" | "DOCUMENT"; name?: string }>;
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
  ingredients: Array<{ materialId: string; name: string; percentage: number; role?: string }>;
  totalPercentage: number;
  /** 供预售下单时构造交付快照。 */
  designIntent: string;
  diffuser_readiness?: DemoDiffuserReadiness;
}

type DemoDiffuserReadiness = { status: 'demo_only'; batch_guides: [] };

export function readDemoDiffuserReadiness(value: unknown): DemoDiffuserReadiness | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Record<string, unknown>;
  if (candidate.status === 'demo_only' && Array.isArray(candidate.batch_guides) && candidate.batch_guides.length === 0) {
    return { status: 'demo_only', batch_guides: [] };
  }
  return undefined;
}

export interface CertificateRecord {
  certificate: CertificatePublic;
  sealed: CertificateSealed;
  generationTrace?: Record<string, unknown>;
  executionAudit?: Record<string, unknown>;
}

function sanitizeGenerationTrace(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  if (source.schemaVersion !== 'SUNSHINE_GENERATION_TRACE_V1'
    && source.schemaVersion !== 'SUNSHINE_GENERATION_TRACE_V2') return undefined;
  const trace: Record<string, unknown> = { schemaVersion: source.schemaVersion };
  const copyString = (key: string, max = 240) => {
    if (typeof source[key] === 'string') trace[key] = (source[key] as string).slice(0, max);
  };
  const copyNumber = (key: string, max = Number.MAX_SAFE_INTEGER) => {
    const number = source[key];
    if (typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 && number <= max) trace[key] = number;
  };
  const sanitizeParameters = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    const parameters: Record<string, unknown> = {};
    if (typeof raw.max_tokens === 'number' && Number.isSafeInteger(raw.max_tokens) && raw.max_tokens > 0) {
      parameters.max_tokens = raw.max_tokens;
    }
    if (raw.response_format && typeof raw.response_format === 'object'
      && (raw.response_format as Record<string, unknown>).type === 'json_object') {
      parameters.response_format = { type: 'json_object' };
    }
    if (raw.thinking && typeof raw.thinking === 'object'
      && (raw.thinking as Record<string, unknown>).type === 'disabled') {
      parameters.thinking = { type: 'disabled' };
    }
    return parameters;
  };
  for (const key of ['requestModel', 'responseModel', 'responseId', 'serviceHost', 'promptSha256',
    'promptVersion', 'inputDigest', 'inputDigestAlgorithm', 'configuredModel', 'callStartedAt',
    'callCompletedAt', 'finishReason', 'taskId', 'lowEvidencePolicyVersion']) copyString(key);
  copyString('evidenceContractVersion');
  for (const key of ['transportTimeoutSeconds', 'durationMs', 'retryCount']) copyNumber(key);
  copyNumber('promptCharacters');
  const parameters = sanitizeParameters(source.requestParameters);
  if (parameters) trace.requestParameters = parameters;
  if (Array.isArray(source.omittedParameters)) {
    trace.omittedParameters = source.omittedParameters
      .filter((item): item is string => ['temperature', 'top_p', 'seed'].includes(String(item)))
      .slice(0, 3);
  }
  if (source.usage && typeof source.usage === 'object' && !Array.isArray(source.usage)) {
    const usage = source.usage as Record<string, unknown>;
    const safeUsage: Record<string, number> = {};
    for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
      const count = usage[key];
      if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) safeUsage[key] = count;
    }
    trace.usage = safeUsage;
  }
  if (Array.isArray(source.inputManifest)) {
    trace.inputManifest = source.inputManifest.slice(0, 9).flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const entry = item as Record<string, unknown>;
      if (typeof entry.sourceId !== 'string' || typeof entry.size !== 'number'
        || !Number.isSafeInteger(entry.size) || entry.size < 0
        || typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(entry.sha256)) return [];
      return [{ sourceId: entry.sourceId.slice(0, 24), size: entry.size, sha256: entry.sha256 }];
    });
  }
  if (source.inputSummary && typeof source.inputSummary === 'object' && !Array.isArray(source.inputSummary)) {
    const summary = source.inputSummary as Record<string, unknown>;
    trace.inputSummary = Object.fromEntries(['textCharacterCount', 'documentCount', 'imageCount']
      .flatMap((key) => typeof summary[key] === 'number' && Number.isSafeInteger(summary[key])
        && summary[key] >= 0 ? [[key, summary[key]]] : []));
  }
  if (Array.isArray(source.attempts)) {
    trace.attempts = source.attempts.slice(0, 8).flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const attempt = item as Record<string, unknown>;
      const safe: Record<string, unknown> = {};
      for (const key of ['serviceHost', 'requestModel', 'responseModel', 'responseId', 'errorCode', 'finishReason', 'attemptedAt', 'completedAt']) {
        if (typeof attempt[key] === 'string') safe[key] = (attempt[key] as string).slice(0, 240);
      }
      if (typeof attempt.maxTokens === 'number' && Number.isSafeInteger(attempt.maxTokens) && attempt.maxTokens > 0) {
        safe.maxTokens = attempt.maxTokens;
      }
      if (typeof attempt.transportTimeoutSeconds === 'number'
        && Number.isSafeInteger(attempt.transportTimeoutSeconds) && attempt.transportTimeoutSeconds > 0) {
        safe.transportTimeoutSeconds = attempt.transportTimeoutSeconds;
      }
      if (attempt.status === 'SUCCEEDED' || attempt.status === 'FAILED') safe.status = attempt.status;
      const attemptParameters = sanitizeParameters(attempt.requestParameters);
      if (attemptParameters) safe.requestParameters = attemptParameters;
      return [safe];
    });
  }
  return trace;
}

/** Shared payment/delivery gate, including migrated historical certificates. */
export function certificateDeliveryIssue(certificateId?: string, expectedFingerprint?: string): string | null {
  if (!certificateId) return 'CERTIFICATE_NOT_FOUND';
  const certificate = publicRecord(certificateId);
  const sealed = sealedRecord(certificateId);
  if (!certificate || !sealed) return 'CERTIFICATE_NOT_FOUND';
  const ingredients = sealed.ingredients;
  if (!certificate.formulaFingerprint || !Array.isArray(ingredients) || !ingredients.length
    || ingredients.some(i => !i.materialId || !Number.isFinite(i.percentage) || i.percentage <= 0)
    || new Set(ingredients.map(i => i.materialId)).size !== ingredients.length
    || !Number.isFinite(sealed.totalPercentage) || Math.abs(sealed.totalPercentage - 100) > 0.01
    || Math.abs(ingredients.reduce((sum, i) => sum + i.percentage, 0) - 100) > 0.01) return 'CERTIFICATE_INVALID';
  if (expectedFingerprint && certificate.formulaFingerprint !== expectedFingerprint) return 'CERTIFICATE_ORDER_MISMATCH';
  if (certificate.formulaAssessment && sanitizeFormulaAssessment(certificate.formulaAssessment)?.decision === 'BLOCKED') return 'FEELING_STRUCTURE_BLOCKED';
  return null;
}

import { PersistentMap, transaction } from './storage.js';
const store = new PersistentMap<CertificateRecord>('certificates', STORE_FILE, normalize);

function clean(value: unknown, max = 240) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalize(value: unknown): CertificateRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const cert = raw.certificate as Record<string, unknown> | undefined;
  if (!cert || typeof cert.certificateId !== "string") return null;
  const sealed = (raw.sealed ?? {}) as Record<string, unknown>;
  const diffuser = readDemoDiffuserReadiness(sealed.diffuser_readiness);
  const generationTrace = sanitizeGenerationTrace(raw.generationTrace);
  const executionAudit = sanitizeExecutionAudit(raw.executionAudit);
  const ingredients = Array.isArray(sealed.ingredients)
    ? sealed.ingredients
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((x) => ({
          materialId: clean(x.materialId, 120),
          name: clean(x.name, 200),
          percentage: Number.isFinite(Number(x.percentage)) ? Number(x.percentage) : 0,
          role: clean(x.role, 40) || undefined,
        }))
    : [];
  return {
    certificate: cert as unknown as CertificatePublic,
    sealed: {
      ingredients,
      totalPercentage: Number.isFinite(Number(sealed.totalPercentage))
        ? Number(sealed.totalPercentage) : 0,
      designIntent: clean(sealed.designIntent, 600),
      ...(diffuser ? { diffuser_readiness: diffuser } : {}),
    },
    ...(generationTrace ? { generationTrace } : {}),
    ...(executionAudit ? { executionAudit } : {}),
  };
}


/**
 * 为一次签发分配唯一编号。
 *
 * 内容哈希（editionId）标识「这一款气味」—— 同样输入会得到同一个 editionId，
 * 这用于验证配方可复现。但凭证本身必须**每一份唯一**，否则两位客户描述出
 * 同样的气味时会拿到同一个编号，归属就无从谈起。
 *
 * 因此编号 = editionId + 版本内流水号：
 *   certificateId  SHE-<editionId 前16位>-<serial 3位>
 *   displayCode    <前4>-<中4>-<后4>（展示用，含流水位）
 */
function allocateCertificateId(editionId: string): { certificateId: string; serial: number } {
  const base = editionId.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  let serial = 1;
  let id = "";
  do {
    id = `SHE-${base.slice(0, 16)}-${String(serial).padStart(3, "0")}`;
    serial += 1;
  } while (store.has(id));
  return { certificateId: id, serial: serial - 1 };
}

/** 保存一份凭证。配方进入 sealed 字段，永不随 publicRecord 返回。 */
export function saveCertificate(
  certificate: CertificatePublic,
  sealed: CertificateSealed,
  generationTrace?: Record<string, unknown>,
  executionAudit?: Record<string, unknown>,
): CertificatePublic {
  return transaction(() => {
  const editionId = certificate.editionId
    || certificate.certificateId.replace(/[^0-9A-Za-z]/g, "");
  const { certificateId, serial } = allocateCertificateId(editionId);
  const compact = certificateId.replace(/[^0-9A-Za-z]/g, "").slice(-12).toUpperCase();
  const stored: CertificatePublic = {
    ...certificate,
    editionId,
    serial,
    certificateId,
    displayCode: `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}`,
  };
  const assessment = sanitizeFormulaAssessment(certificate.formulaAssessment);
  if (certificate.formulaAssessment && !assessment) throw new Error('FORMULA_ASSESSMENT_INVALID');
  if (assessment?.decision === 'BLOCKED') throw new Error('FEELING_STRUCTURE_BLOCKED');
  if (assessment) stored.formulaAssessment = assessment;
  const privateTrace = sanitizeGenerationTrace(generationTrace);
  const privateAudit = sanitizeExecutionAudit(executionAudit);
  store.set(certificateId, {
    certificate: stored,
    sealed,
    ...(privateTrace ? { generationTrace: privateTrace } : {}),
    ...(privateAudit ? { executionAudit: privateAudit } : {}),
  });
  return stored;
  });
}

/**
 * 取对外视图 —— 只返回凭证本身，不含 sealed。
 * 所有对外接口都必须走这个函数。
 */
export function publicRecord(certificateId: string): CertificatePublic | undefined {
  return store.get(certificateId)?.certificate;
}

/**
 * 取封存配方 —— 仅供服务端内部（下单时构造交付快照、管理端复核）使用。
 * 不要把这个返回值直接放进任何 res.json()。
 */
export function sealedRecord(certificateId: string): CertificateSealed | undefined {
  return store.get(certificateId)?.sealed;
}

/** Internal server-side provenance only; never included by publicRecord/listCertificates. */
export function getGenerationTrace(certificateId: string): Record<string, unknown> | undefined {
  return store.get(certificateId)?.generationTrace;
}

/** Private stage evidence. Public readers receive formulaAssessment only. */
export function getExecutionAudit(certificateId: string): Record<string, unknown> | undefined {
  return store.get(certificateId)?.executionAudit;
}

export function listCertificates(): CertificatePublic[] {
  return Array.from(store.values())
    .map((rec) => rec.certificate)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export function certificateCount(): number {
  return store.size;
}
