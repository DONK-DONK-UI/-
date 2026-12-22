import { runPipeline } from '../pipeline-bridge.js';
import { splitCertificate } from '../engine.js';
import { saveCertificate } from '../certificate-store.js';
import { createOrder, CREATION_PRICE_CENTS, orderView } from '../orders.js';
import { chooseTone } from '../card-tone.js';
import { isCreator } from '../team.js';
import { fulfilOrder } from '../fulfil.js';
import { generateIdentity } from '../naming.js';
import { buildInterpretation } from '../interpretation.js';
import { assetsByOwner, PRESET_COVERS } from '../assets.js';
import { safePublicEvidence } from './contract.js';
import { getPrivateInput, updateClaim } from './jobs.js';
import { transaction, PersistentMap } from '../storage.js';
import { sanitizeFormulaAssessment, sanitizeExecutionAudit } from '../formula-assessment.js';
import { recordPipelineAttempts } from './model-trace.js';
const failedAudits = new PersistentMap('creation-execution-audits');
export async function processCreation(job) {
    const input = getPrivateInput(job.id);
    if (!input)
        throw new Error('CREATION_INPUT_MISSING');
    const out = await runPipeline({ op: 'pipeline', disclosure: 'full', text: input.text,
        taskId: job.id,
        images: input.images ?? [], documents: input.documents ?? [],
        feelingExplicit: input.feelingExplicit ?? {}, feelingOverrides: input.feelingOverrides ?? {} });
    // 未匹配任何预制香：不签凭证、不建单，转入「新香研发中」许愿流程。
    // pipeline 在解读阶段已真实调用模型，这里只做分流，不额外消耗 token。
    if (String(out.matchStatus || '') === 'UNMATCHED_DEVELOPING') {
        const nearest = out.nearestPreset;
        transaction(() => {
            updateClaim(job, { status: 'FAILED', errorCode: 'PRESET_UNMATCHED_DEVELOPING', nearestPreset: nearest });
        });
        return;
    }
    const rawTrace = out.generationTrace;
    if (rawTrace && typeof rawTrace === 'object' && !Array.isArray(rawTrace)) {
        recordPipelineAttempts(job.id, rawTrace);
    }
    if (!out.ok) {
        const assessment = sanitizeFormulaAssessment(out.formulaAssessment);
        const audit = sanitizeExecutionAudit(out.executionAudit);
        if (assessment || audit)
            transaction(() => {
                updateClaim(job, assessment ? { formulaAssessment: assessment } : {});
                if (audit)
                    failedAudits.set(job.id, audit);
            });
        throw new Error(`PIPELINE_FAILED:${String(out.error || out.stage || 'UNKNOWN')}`);
    }
    const generationTrace = out.generationTrace;
    if (!generationTrace || typeof generationTrace !== 'object' || Array.isArray(generationTrace)
        || !['SUNSHINE_GENERATION_TRACE_V1', 'SUNSHINE_GENERATION_TRACE_V2'].includes(String(generationTrace.schemaVersion))
        || generationTrace.taskId !== job.id
        || typeof generationTrace.inputDigest !== 'string') {
        throw new Error('GENERATION_TRACE_MISSING');
    }
    const split = splitCertificate(out);
    if (!split)
        throw new Error('FORMULA_SPLIT_FAILED');
    const cert = split.certificate;
    if (!cert.formulaAssessment || cert.formulaAssessment.numeric.status !== 'PASS'
        || !split.executionAudit || split.executionAudit.taskId !== job.id)
        throw new Error('EXECUTION_ASSESSMENT_MISSING');
    const profile = cert.feelingProfile ?? [];
    const evidence = safePublicEvidence(cert.dimensionEvidence, new Set((input.inputSources ?? []).map((s) => s.sourceId)));
    const clues = evidence.filter(e => e.scope !== 'EFFECTIVE_SETTING').slice(0, 8)
        .map(e => `${e.sourceId}: ${e.observation}`).join('\n');
    const text = String(input.text || '');
    const presetPublic = (out.preset_public && typeof out.preset_public === 'object')
        ? out.preset_public
        : undefined;
    const notesPyramid = (presetPublic?.notes_pyramid && typeof presetPublic.notes_pyramid === 'object')
        ? {
            top: String(presetPublic.notes_pyramid.top || ''),
            heart: String(presetPublic.notes_pyramid.heart || ''),
            base: String(presetPublic.notes_pyramid.base || ''),
        }
        : undefined;
    // 仅当用户输入明确提到“上一支/上次那支”时，才带入上一支作品背景；否则严禁强行对比上一支
    let previousWorkHint;
    if (/(上一支|上次那支|之前那支|上次调的|上次的香|对比上次)/.test(text)) {
        try {
            const prev = assetsByOwner(job.userId)[0];
            if (prev) {
                const prevMoods = (prev.interpretation?.feelings?.length
                    ? prev.interpretation.feelings
                    : (prev.feelingProfile ?? []).flatMap((g) => g.high ?? [])).slice(0, 3);
                const moodStr = prevMoods.length ? `（主基调：${prevMoods.join('、')}）` : '';
                previousWorkHint = `上一支作品为《${prev.name}》${moodStr}。`;
            }
        }
        catch {
            previousWorkHint = undefined;
        }
    }
    const empathyCtx = {
        presetName: presetPublic?.name ? String(presetPublic.name) : undefined,
        notesPyramid,
        previousWorkHint,
    };
    // 即使命中 12 支预制成品香，也保留由大模型基于本次照片/文字线索个性化生成的 story 与解读，绝不用固定静态模板覆盖。
    const [identity, interpretation] = await Promise.all([
        generateIdentity(profile, [text, clues].filter(Boolean).join('\n').slice(0, 5000), job.id, job.inputDigest, empathyCtx),
        buildInterpretation(profile, text, Number(cert.materialCount || 0), evidence, {
            taskId: job.id,
            inputDigest: job.inputDigest,
            ...empathyCtx,
        }),
    ]);
    const cardTone = await chooseTone(identity.nameCandidates[0], identity.tagline, identity.description);
    transaction(() => {
        updateClaim(job, { status: 'SAVING', formulaAssessment: cert.formulaAssessment });
        const stored = saveCertificate({ ...cert, inputSources: input.inputSources ?? [], sourceManifest: input.sourceManifest ?? [],
            dimensionEvidence: evidence }, split.sealed, generationTrace, split.executionAudit);
        const teamCreation = isCreator(job.userId);
        const order = createOrder({ kind: 'FORMULA', userId: job.userId, teamCreation, voucherOpen: !teamCreation,
            cardTone, amountCents: teamCreation ? 0 : CREATION_PRICE_CENTS,
            idempotencyKey: job.idempotencyKey, inputDigest: job.inputDigest, creationJobId: job.id,
            feelingProfile: profile, sourceText: text.slice(0, 1200), sourceType: input.images?.length ? 'IMAGE' : 'TEXT',
            certificateId: stored.certificateId, formulaFingerprint: cert.formulaFingerprint, identityStatus: 'READY',
            nameCandidates: identity.nameCandidates, tagline: identity.tagline, description: identity.description,
            cover: PRESET_COVERS[0], interpretation });
        // 仅限本地开发测试免付款直出（生产环境 NODE_ENV=production 永远不生效）
        let finalOrder = order;
        if (teamCreation || (process.env.NODE_ENV !== 'production' && process.env.SUNSHINE_LOCAL_AUTO_FULFIL === 'true')) {
            const fulfilled = fulfilOrder(order.id, teamCreation ? 'team' : 'admin');
            if (teamCreation && (!fulfilled.ok || !fulfilled.assetId))
                throw new Error('TEAM_DELIVERY_FAILED');
            if (fulfilled.ok && fulfilled.order) {
                finalOrder = fulfilled.order;
            }
        }
        updateClaim(job, { status: 'READY', orderId: finalOrder.id, response: {
                creationId: job.id, order: orderView(finalOrder), serviceQr: '/brand/enterprise-wechat-poster.jpg',
                preview: { feelingProfile: profile, feeling24D: cert.feeling24D, inferredFeeling24D: cert.inferredFeeling24D,
                    feelingOrigins: cert.feelingOrigins, dimensionEvidence: evidence, evidenceStatus: cert.evidenceStatus,
                    inputSources: input.inputSources ?? [], materialCount: cert.materialCount,
                    formulaAssessment: cert.formulaAssessment ?? null },
            } });
    });
}
