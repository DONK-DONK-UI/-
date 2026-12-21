/**
 * 真实链路路由：文字/图片 → 感觉 → 原料 → 架构 → 配方（服务端封存）。
 *
 * 产品约定（重要）
 * ----------------
 * 对外只交付「凭证」—— 编号 + 气味画像 + 配方指纹。
 * 原料名与比例属于资产保密部分，不随凭证返回。
 * 完整的配方内容仅通过 disclosure="full" 在内部/管理端取用。
 *
 * 与 scent.ts 的档案体验版并存：
 *   /api/scent/*    档案匹配（archive-simulation）
 *   /api/engine/*   真实推理链路（林缘 473 画像 + 配比求解）
 */
import type { Express, Request, Response } from "express";
import { runPipeline, runFullPipeline, checkPipelineHealth } from "./pipeline-bridge.js";
import { requireAdmin } from "./admin-auth.js";
import { attachUser, requireUser } from './auth.js';
import { previewLimit } from './creation/admission.js';
import { sanitizeFormulaAssessment, sanitizeExecutionAudit } from './formula-assessment.js';
import {
  saveCertificate,
  publicRecord,
  sealedRecord,
  listCertificates,
  certificateCount,
  readDemoDiffuserReadiness,
  type CertificatePublic,
  type CertificateSealed,
} from "./certificate-store.js";

/** 图片体积上限（base64 前）。端点对多模态输入有预算限制。 */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * 从 Python 返回的完整结果里抽出「可公开的凭证」与「必须封存的配方」。
 *
 * 这个函数是唯一的拆分点 —— 之后所有对外响应都只走 certificate，
 * sealed 只能传给 certificate-store。
 */
export type SealedFormula = CertificateSealed;

/**
 * 导出给 app-routes 复用。
 *
 * 之前 App 的下单流程只把 certificateId 与指纹存进订单，8 个原料与配比
 * 用完就丢了 —— 导致「制作成香水」无料可下。现在下单时也会调用这里，
 * 把 sealed 落盘到 certificate-store。
 */
export function splitCertificate(out: Record<string, any>): {
  certificate: CertificatePublic;
  sealed: SealedFormula;
  executionAudit?: Record<string, unknown>;
} | null {
  const cert = out.certificate as Record<string, any> | undefined;
  if (!cert || typeof cert.certificateId !== "string") return null;

  const result = (out.result ?? {}) as Record<string, any>;
  const candidate = (result.candidate ?? {}) as Record<string, any>;
  if (!(result.status === "FORMULA_READY" || result.status === "FORMULA_RESEARCH_ONLY")) return null;
  if (!result.validation || result.validation.status !== "PASS") return null;
  const arch = (out.architecture ?? {}) as Record<string, any>;
  const roleById = new Map<string, Record<string, any>>(
    (arch.selected_materials ?? []).map((m: Record<string, any>) => [m.knowledge_material_id, m]),
  );

  const ingredients = (candidate.ingredients ?? []).map((x: Record<string, any>) => ({
    materialId: String(x.knowledge_material_id ?? ""),
    name: String(x.material_name ?? ""),
    percentage: Number(x.percentage_w_w ?? 0),
    role: roleById.get(x.knowledge_material_id)?.formula_structural_role
      ?? x.formula_structural_role
      ?? undefined,
  }));

  // 研究证书也必须通过数值完整性检查，不能签发空/缺身份/非 100% 的“假配方”。
  if (!ingredients.length || ingredients.length > 100) return null;
  if (ingredients.some((i: { materialId: string; name: string; percentage: number }) =>
    !i.materialId || !Number.isFinite(i.percentage) || i.percentage <= 0)) return null;
  const unique = new Set(ingredients.map((i: { materialId: string }) => i.materialId));
  if (unique.size !== ingredients.length) return null;
  const sum = ingredients.reduce((total: number, i: { percentage: number }) => total + i.percentage, 0);
  if (Math.abs(sum - 100) > 0.01) return null;
  const assessment = sanitizeFormulaAssessment(cert.formulaAssessment);
  if (cert.formulaAssessment && (!assessment || assessment.decision === 'BLOCKED')) return null;

  const diffuser = out.library_mode === 'demo' && cert.boundary?.libraryMode === 'demo'
    ? readDemoDiffuserReadiness(out.diffuser_readiness)
    : undefined;
  return {
    certificate: { ...cert, ...(assessment ? { formulaAssessment: assessment } : {}) } as unknown as CertificatePublic,
    executionAudit: sanitizeExecutionAudit(out.executionAudit),
    sealed: {
      ingredients,
      totalPercentage: Number(
        ingredients.reduce((s: number, i: { percentage: number }) => s + i.percentage, 0).toFixed(4),
      ),
      designIntent: String(arch.design_intent?.statement ?? out.input_text ?? "").slice(0, 600),
      ...(diffuser ? { diffuser_readiness: diffuser } : {}),
      // 命中的预制香公开档案（编号/名称/价位），供后台下料单标注本单香型；
      // 只含公开字段，配方内容仍在 ingredients 内部闭环。
      ...(out.preset_match && typeof out.preset_match === "object"
        ? { preset_match: out.preset_match } : {}),
      ...(result.diffuser_system && typeof result.diffuser_system === "object"
        ? { diffuser_system: result.diffuser_system } : {}),
      ...(result.batch_guides && typeof result.batch_guides === "object"
        ? { batch_guides: result.batch_guides } : {}),
      ...(Array.isArray(result.sop_steps) && result.sop_steps.length > 0
        ? { sop_steps: result.sop_steps } : {}),
    },
  };
}

export function registerEngineRoutes(app: Express) {
  /** 链路自检：各 Python 模块是否可加载。 */
  app.get("/api/engine/health", async (_req: Request, res: Response) => {
    const out = await checkPipelineHealth();
    return res.status(out.ok ? 200 : 503).json(out);
  });

  /**
   * 完整链路。
   * body: { text?, image_base64?, feeling?, max_count?, intent?, disclosure? }
   * text / image_base64 / feeling 至少给一个。
   * disclosure 默认 certificate（对外）；full 仅内部使用。
   */
  app.post("/api/engine/formula", requireAdmin, async (req: Request, res: Response) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const imageRaw = typeof req.body?.image_base64 === "string" ? req.body.image_base64 : "";
    const feeling =
      req.body?.feeling && typeof req.body.feeling === "object" ? req.body.feeling : null;

    if (!text && !imageRaw && !feeling) {
      return res.status(400).json({ error: "请提供文字描述、图片或感觉向量" });
    }
    if (imageRaw.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({
        error: `图片过大（上限 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB）`,
      });
    }

    const options: Record<string, unknown> = {};
    if (feeling) options.feeling = feeling;
    if (imageRaw) options.image_base64 = imageRaw;
    if (req.body?.intent) options.intent = String(req.body.intent);
    if (req.body?.max_count) options.max_count = Number(req.body.max_count);
    if (req.body?.min_count) options.min_count = Number(req.body.min_count);
    if (req.body?.limit) options.limit = Number(req.body.limit);

    // 内部调用需要同时拿到配方（用于落库封存），因此始终请求 full；
    // 对外响应由下面的拆分逻辑决定，不会把配方带出去。
    options.disclosure = "full";

    const out = text
      ? await runFullPipeline(text, options)
      : await runPipeline({ op: "pipeline", ...options });

    if (!out.ok) {
      const err = String(out.error || "");
      const status = /CPA_|SPAWN|TIMEOUT/.test(err) ? 502 : 500;
      return res.status(status).json(out);
    }

    // 拆分：凭证对外，配方落库封存。
    // saveCertificate 会分配唯一编号（同款气味共享 editionId，但每份凭证流水号不同）。
    const split = splitCertificate(out);
    if (!split || !split.certificate.formulaAssessment || !split.executionAudit) {
      return res.status(500).json({ ok: false, error: "CERTIFICATE_BUILD_FAILED" });
    }
    const stored = saveCertificate(split.certificate, split.sealed,
      out.generationTrace as Record<string, unknown> | undefined, split.executionAudit);

    const wantFull =
      String(req.body?.disclosure || "").toLowerCase() === "full";

    if (wantFull) {
      const arch = (out.architecture ?? {}) as Record<string, any>;
      const result = (out.result ?? {}) as Record<string, any>;
      const candidate = (result.candidate ?? {}) as Record<string, any>;
      const roleById = new Map<string, Record<string, any>>(
        (arch.selected_materials ?? []).map((m: Record<string, any>) => [m.knowledge_material_id, m]),
      );
      return res.json({
        ok: true,
        certificate: stored,
        ingredients: (candidate.ingredients ?? []).map((x: Record<string, any>) => {
          const meta = roleById.get(x.knowledge_material_id) ?? {};
          return {
            materialId: x.knowledge_material_id,
            name: x.material_name,
            percentage: Number(x.percentage_w_w ?? 0),
            structuralRole: meta.formula_structural_role ?? x.formula_structural_role,
            participationLevel: meta.formula_participation_level ?? x.participation_level,
            roleBasis: meta.role_decision_provenance?.basis ?? null,
          };
        }),
        totalPercentage: split.sealed.totalPercentage,
        status: result.status,
        reasoning: arch.reasoning_summary,
        timings: out.timings,
        op: "formula",
      });
    }

    // 对外：只有凭证 + 指纹，没有配方
    return res.json({
      ok: true,
      certificate: stored,
      formulaStatus: (out as Record<string, any>).formula_status ?? null,
      sealed: {
        note: "配方内容已封存，未随本次响应返回。",
        fingerprint: stored.formulaFingerprint,
      },
      timings: out.timings,
      op: "formula",
    });
  });

  /** 取回已签发的凭证。对外接口，永远不含配方。 */
  app.get("/api/engine/certificate/:certificateId", requireAdmin, (req: Request, res: Response) => {
    const cert = publicRecord(req.params.certificateId);
    if (!cert) return res.status(404).json({ error: "凭证不存在" });
    return res.json({ ok: true, certificate: cert });
  });

  /** 管理端：凭证列表（仅编号与元数据，不含配方）。 */
  app.get("/api/engine/certificates", requireAdmin, (req: Request, res: Response) => {
    return res.json({ ok: true, count: certificateCount(), certificates: listCertificates() });
  });

  /**
   * 仅解译：文字或图片 → 24D 感觉。前端用于预览。
   */
  app.post("/api/engine/interpret", attachUser, requireUser, previewLimit, async (req: Request, res: Response) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const imageRaw = typeof req.body?.image_base64 === "string" ? req.body.image_base64 : "";
    if (text.length > 26000) return res.status(413).json({ code: 'TEXT_TOO_LONG' });
    if (!text && !imageRaw) {
      return res.status(400).json({ error: "请提供文字描述或图片" });
    }
    if (imageRaw.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({
        error: `图片过大（上限 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB）`,
      });
    }
    const out = await runPipeline({
      op: "interpret",
      ...(text ? { text } : {}),
      ...(imageRaw ? { image_base64: imageRaw } : {}),
    });
    if (!out.ok) {
      const status = /CPA_|SPAWN|TIMEOUT/.test(String(out.error)) ? 502 : 500;
      return res.status(status).json(out);
    }
    return res.json(out);
  });

  /**
   * 内部：按凭证编号取回封存配方。需要 x-internal-disclosure 头。
   * 用于管理端与调香师复核/制作，不对普通用户开放。
   */
  app.get("/api/engine/certificate/:certificateId/sealed", requireAdmin, (req: Request, res: Response) => {
    const sealed = sealedRecord(req.params.certificateId);
    const cert = publicRecord(req.params.certificateId);
    if (!sealed || !cert) return res.status(404).json({ error: "凭证不存在" });
    return res.json({
      ok: true,
      certificate: cert,
      ingredients: sealed.ingredients,
      totalPercentage: sealed.totalPercentage,
      designIntent: sealed.designIntent,
    });
  });
}
