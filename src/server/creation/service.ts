import { runPipeline } from '../pipeline-bridge.js';
import { splitCertificate } from '../engine.js';
import { saveCertificate } from '../certificate-store.js';
import { createOrder, FORMULA_PRICE_CENTS, orderView } from '../orders.js';
import { generateIdentity } from '../naming.js';
import { buildInterpretation } from '../interpretation.js';
import { PRESET_COVERS } from '../assets.js';
import { safePublicEvidence } from './contract.js';
import { getPrivateInput, updateClaim, type CreationJob } from './jobs.js';
import { transaction, PersistentMap } from '../storage.js';
import { sanitizeFormulaAssessment, sanitizeExecutionAudit } from '../formula-assessment.js';
import { recordPipelineAttempts } from './model-trace.js';
const failedAudits = new PersistentMap<Record<string, unknown>>('creation-execution-audits');

export async function processCreation(job: CreationJob): Promise<void> {
  const input = getPrivateInput(job.id);
  if (!input) throw new Error('CREATION_INPUT_MISSING');
  const out = await runPipeline({ op: 'pipeline', disclosure: 'full', text: input.text,
    taskId: job.id,
    images: input.images ?? [], documents: input.documents ?? [],
    feelingExplicit: input.feelingExplicit ?? {}, feelingOverrides: input.feelingOverrides ?? {} });
  // 未匹配任何预制香：不签凭证、不建单，转入「新香研发中」许愿流程。
  // pipeline 在解读阶段已真实调用模型，这里只做分流，不额外消耗 token。
  if (String((out as Record<string, unknown>).matchStatus || '') === 'UNMATCHED_DEVELOPING') {
    const nearest = (out as Record<string, unknown>).nearestPreset as CreationJob['nearestPreset'] | undefined;
    transaction(() => {
      updateClaim(job, { status: 'FAILED', errorCode: 'PRESET_UNMATCHED_DEVELOPING', nearestPreset: nearest });
    });
    return;
  }
  const rawTrace = out.generationTrace;
  if (rawTrace && typeof rawTrace === 'object' && !Array.isArray(rawTrace)) {
    recordPipelineAttempts(job.id, rawTrace as Record<string, unknown>);
  }
  if (!out.ok) {
    const assessment = sanitizeFormulaAssessment(out.formulaAssessment);
    const audit = sanitizeExecutionAudit(out.executionAudit);
    if (assessment || audit) transaction(() => {
      updateClaim(job, assessment ? { formulaAssessment: assessment } : {});
      if (audit) failedAudits.set(job.id, audit);
    });
    throw new Error(`PIPELINE_FAILED:${String(out.error || out.stage || 'UNKNOWN')}`);
  }
  const generationTrace = out.generationTrace;
  if (!generationTrace || typeof generationTrace !== 'object' || Array.isArray(generationTrace)
    || !['SUNSHINE_GENERATION_TRACE_V1', 'SUNSHINE_GENERATION_TRACE_V2'].includes(String((generationTrace as Record<string, unknown>).schemaVersion))
    || (generationTrace as Record<string, unknown>).taskId !== job.id
    || typeof (generationTrace as Record<string, unknown>).inputDigest !== 'string') {
    throw new Error('GENERATION_TRACE_MISSING');
  }
  const split = splitCertificate(out);
  if (!split) throw new Error('FORMULA_SPLIT_FAILED');
  const cert = split.certificate;
  if (!cert.formulaAssessment || cert.formulaAssessment.numeric.status !== 'PASS'
    || !split.executionAudit || split.executionAudit.taskId !== job.id) throw new Error('EXECUTION_ASSESSMENT_MISSING');
  const profile = cert.feelingProfile ?? [];
  const evidence = safePublicEvidence(cert.dimensionEvidence, new Set<string>((input.inputSources ?? []).map((s: any) => s.sourceId)));
  const clues = evidence.filter(e => e.scope !== 'EFFECTIVE_SETTING').slice(0,8)
    .map(e => `${e.sourceId}: ${e.observation}`).join('\n');
  const text = String(input.text || '');
  const [identity, interpretation] = await Promise.all([
    generateIdentity(profile, [text, clues].filter(Boolean).join('\n').slice(0,5000), job.id, job.inputDigest),
    buildInterpretation(profile, text, Number(cert.materialCount || 0), evidence),
  ]);
  transaction(() => {
    updateClaim(job, { status: 'SAVING', formulaAssessment: cert.formulaAssessment });
    const stored = saveCertificate({ ...cert, inputSources: input.inputSources ?? [], sourceManifest: input.sourceManifest ?? [],
      dimensionEvidence: evidence }, split.sealed, generationTrace as Record<string, unknown>, split.executionAudit);
    const order = createOrder({ kind: 'FORMULA', userId: job.userId, amountCents: FORMULA_PRICE_CENTS,
      idempotencyKey: job.idempotencyKey, inputDigest: job.inputDigest, creationJobId: job.id,
      feelingProfile: profile, sourceText: text.slice(0,1200), sourceType: input.images?.length ? 'IMAGE' : 'TEXT',
      certificateId: stored.certificateId, formulaFingerprint: cert.formulaFingerprint, identityStatus: 'READY',
      nameCandidates: identity.nameCandidates, tagline: identity.tagline, description: identity.description,
      cover: PRESET_COVERS[0], interpretation });
    updateClaim(job, { status: 'READY', orderId: order.id, response: {
      creationId: job.id, order: orderView(order), serviceQr: '/brand/enterprise-wechat-poster.jpg',
      preview: { feelingProfile: profile, feeling24D: cert.feeling24D, inferredFeeling24D: cert.inferredFeeling24D,
        feelingOrigins: cert.feelingOrigins, dimensionEvidence: evidence, evidenceStatus: cert.evidenceStatus,
        inputSources: input.inputSources ?? [], materialCount: cert.materialCount,
        formulaAssessment: cert.formulaAssessment ?? null },
    } });
  });
}
