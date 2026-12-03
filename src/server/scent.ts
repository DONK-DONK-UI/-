import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as uuidv4 } from "uuid";
import type { Express, Request, Response } from "express";
import { listPaymentOrders } from "./payment.js";
import { requireAdmin } from "./admin-auth.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, "..", "data", "scent-recommendations.json");
const JOB_FILE = path.join(__dirname, "..", "data", "scent-analysis-jobs.json");
const FORMULA_FILE = path.join(__dirname, "..", "data", "formula-catalog.json");

export type ScentMode = "passive" | "description" | "formula";
export type AnalysisStatus = "queued" | "analyzing" | "complete" | "failed";

interface ArchiveIngredient {
  source_name?: string;
  normalized_percentage?: string | number;
  amount?: string | number;
  unit?: string;
  role?: string;
}

interface ArchiveFormula {
  formula_id: string;
  formula_name: string;
  formula_type?: string;
  author?: string;
  accords?: string[];
  descriptors?: string[];
  odor_family?: string[];
  ingredients?: ArchiveIngredient[];
  evidence_level?: string;
  physical_validation?: boolean;
}

interface FormulaComponent {
  material: string;
  ratio: number;
  role: string;
}

export interface ScentRecommendation {
  id: string;
  mode: ScentMode;
  name: string;
  productLabel: string;
  summary: string;
  story: string;
  sourceSummary: string;
  notes: {
    top: string[];
    heart: string[];
    base: string[];
  };
  signals: string[];
  confidence: number;
  engine: "archive-simulation";
  createdAt: string;
  inputPreview: Record<string, unknown>;
  formula: {
    formulaId: string;
    displayName: string;
    formulaName: string;
    formulaType: string;
    source: string;
    components: FormulaComponent[];
    physicalValidation: boolean;
    safetyNotice: string;
  };
  visual: {
    imageKey: string;
    prompt: string;
  };
  generation: {
    label: "配方档案体验版";
    disclaimer: string;
  };
}

export interface ScentAnalysisJob {
  id: string;
  mode: ScentMode;
  status: AnalysisStatus;
  createdAt: string;
  startedAt: string;
  durationMs: number;
  input: Record<string, unknown>;
  inputPreview: Record<string, unknown>;
  recommendationId?: string;
  error?: string;
}

const ANALYSIS_STAGES = [
  { id: "intake", label: "收录素材", detail: "正在建立本次气味档案" },
  { id: "signals", label: "提取气味线索", detail: "正在归纳场景、意象与偏好" },
  { id: "archive", label: "匹配配方档案", detail: "正在从配方资料中检索结构" },
  { id: "balance", label: "平衡气味比例", detail: "正在整理前、中、后调与比例" },
  { id: "record", label: "生成专属档案", detail: "正在完成香水与视觉说明" },
] as const;

const PROFILES = [
  {
    keys: ["雨", "绿", "茶", "春", "木", "苔", "清新"],
    label: "清透绿意调",
    summary: "像雨停之后，叶片和空气一起亮起来。",
    story: "本次档案把清新的空气感放在前面，再用柔软的植物与木质线条把气味收住，留下一种干净、低声而有边界的靠近感。",
    signals: ["清透", "低甜度", "植物感", "日常留白"],
    notes: { top: ["青柚", "雨后叶片"], heart: ["轻茶", "湿润苔藓"], base: ["浅木", "白麝香"] },
    visualTone: "wet green leaves, clear glass, silver rain light",
  },
  {
    keys: ["暖", "光", "木", "檀", "秋", "土", "火", "安静"],
    label: "温暖木质调",
    summary: "一束斜照进房间的暖光，安静而有重量。",
    story: "本次档案以柔和暖意开场，逐渐聚拢到纸张、树脂和干燥木材般的质地。它不追求强烈扩散，而把存在感留在靠近之后。",
    signals: ["暖光", "木质", "安静", "柔和留香"],
    notes: { top: ["晒过的纸张", "温润香柠"], heart: ["树脂", "干燥木材"], base: ["檀木", "柔软麝香"] },
    visualTone: "late afternoon sunlight, warm amber glass, walnut wood",
  },
  {
    keys: ["夜", "白花", "水", "清醒", "金", "冷", "海"],
    label: "洁净白花调",
    summary: "夜色里一盏不刺眼的灯，干净而有方向感。",
    story: "本次档案保留了空气和水汽的空间感，再让花香以克制的方式穿过中段。最后落在轻盈、干净、带一点距离感的底色上。",
    signals: ["洁净", "白花", "轻盈", "清醒边界"],
    notes: { top: ["晨露", "白柚皮"], heart: ["橙花", "白色花瓣"], base: ["净感麝香", "微咸空气"] },
    visualTone: "cool white florals, moonlit glass, blue-black water reflection",
  },
  {
    keys: ["甜", "果", "咖啡", "奶", "约会", "浪漫", "夏"],
    label: "柔甜果香调",
    summary: "像一枚被阳光晒过的果实，明亮但不急于表态。",
    story: "本次档案把明快、柔甜的气味线索放在前段，并以更安静的质地收尾，让整体不落入直白的甜，而是留住一点温度和余韵。",
    signals: ["果香", "明亮", "柔甜", "亲近感"],
    notes: { top: ["熟杏", "柑橘皮"], heart: ["白花蜜", "柔软奶香"], base: ["香草", "轻琥珀"] },
    visualTone: "sunlit fruit peel, honeyed glass, soft cream paper",
  },
] as const;

const DISPLAY_NAMES = ["雨桥青苔", "暖窗留白", "月下白绢", "午后琥珀", "雾里青柚", "茶室光影", "石阶晚风", "静海微光", "纸上檀木", "花园回声", "秋木慢语", "晨雾橙花"];

let recommendations = new Map<string, ScentRecommendation>();
let jobs = new Map<string, ScentAnalysisJob>();
let archive: ArchiveFormula[] = [];

function ensureDataDir() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
}

function now() {
  return new Date().toISOString();
}

function cleanText(value: unknown, max = 300) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function loadRecommendations() {
  try {
    ensureDataDir();
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    const entries = Object.entries(raw as Record<string, unknown>)
      .filter(([, value]) => value && typeof value === "object") as Array<[string, ScentRecommendation]>;
    recommendations = new Map(entries);
  } catch (error) {
    console.error("[Scent] Failed to load recommendations:", error);
  }
}

function saveRecommendations() {
  try {
    ensureDataDir();
    fs.writeFileSync(DATA_FILE, JSON.stringify(Object.fromEntries(recommendations), null, 2), "utf8");
  } catch (error) {
    console.error("[Scent] Failed to save recommendations:", error);
  }
}

function loadJobs() {
  try {
    ensureDataDir();
    if (!fs.existsSync(JOB_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(JOB_FILE, "utf8"));
    const entries = Object.entries(raw as Record<string, unknown>)
      .filter(([, value]) => value && typeof value === "object") as Array<[string, ScentAnalysisJob]>;
    jobs = new Map(entries);
  } catch (error) {
    console.error("[Scent] Failed to load analysis jobs:", error);
  }
}

function saveJobs() {
  try {
    ensureDataDir();
    fs.writeFileSync(JOB_FILE, JSON.stringify(Object.fromEntries(jobs), null, 2), "utf8");
  } catch (error) {
    console.error("[Scent] Failed to save analysis jobs:", error);
  }
}

function loadArchive() {
  try {
    if (!fs.existsSync(FORMULA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(FORMULA_FILE, "utf8"));
    const items = Array.isArray(raw?.items) ? raw.items : Array.isArray(raw) ? raw : [];
    archive = items.filter((item: unknown): item is ArchiveFormula => Boolean(
      item && typeof item === "object" &&
      typeof (item as ArchiveFormula).formula_id === "string" &&
      typeof (item as ArchiveFormula).formula_name === "string" &&
      Array.isArray((item as ArchiveFormula).ingredients),
    ));
  } catch (error) {
    console.error("[Scent] Failed to load formula archive:", error);
  }
}

loadRecommendations();
loadJobs();
loadArchive();

function previewInput(input: Record<string, unknown>) {
  const preview: Record<string, unknown> = {};
  ["fileName", "imageName", "location", "zodiac", "birthDate", "birthHour", "element", "text", "description"].forEach((key) => {
    const value = input[key];
    if (typeof value === "string" && value.trim()) preview[key] = value.trim().slice(0, 160);
  });
  ["mood", "liked", "disliked"].forEach((key) => {
    if (Array.isArray(input[key])) preview[key] = input[key].slice(0, 8);
  });
  return preview;
}

function inputText(input: Record<string, unknown>) {
  const values: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === "string" && value.trim()) values.push(value.trim());
    if (Array.isArray(value)) value.forEach(collect);
  };
  Object.values(input).forEach(collect);
  return values.join(" ").toLowerCase();
}

function buildSourceSummary(mode: ScentMode, input: Record<string, unknown>) {
  const parts: string[] = [];
  if (mode === "passive") {
    if (input.imageName || input.fileName) parts.push(`已收录 ${cleanText(input.fileName || input.imageName, 50) || "一份素材"}`);
    if (input.zodiac) parts.push(`生肖意象：${cleanText(input.zodiac, 20)}`);
    if (input.birthDate) parts.push("已收录出生日期意象");
    if (input.birthHour) parts.push("已收录出生时辰意象");
    if (input.element) parts.push(`五行偏好：${cleanText(input.element, 20)}`);
    if (input.location) parts.push(`地点：${cleanText(input.location, 40)}`);
    if (input.text) parts.push("已收录补充描述");
  } else {
    parts.push("已收录一段感受描述");
    if (Array.isArray(input.mood) && input.mood.length) parts.push(`氛围：${input.mood.map((item) => cleanText(item, 20)).filter(Boolean).join("、")}`);
    if (Array.isArray(input.liked) && input.liked.length) parts.push(`偏好：${input.liked.map((item) => cleanText(item, 20)).filter(Boolean).join("、")}`);
  }
  return parts.length ? parts.join(" · ") : "已收录调香输入";
}

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function chooseProfile(text: string) {
  const profile = PROFILES.map((candidate) => ({
    candidate,
    score: candidate.keys.reduce((total, key) => total + (text.includes(key) ? 1 : 0), 0),
  })).sort((a, b) => b.score - a.score)[0];
  return profile?.score ? profile.candidate : PROFILES[hash(text || "sunshine") % PROFILES.length];
}

function archiveSearchText(formula: ArchiveFormula) {
  return [
    formula.formula_name,
    ...(formula.accords || []),
    ...(formula.descriptors || []),
    ...(formula.odor_family || []),
    ...(formula.ingredients || []).map((item) => item.source_name || ""),
  ].join(" ").toLowerCase();
}

function queryTerms(text: string, profile: typeof PROFILES[number]) {
  const terms = new Set<string>();
  profile.keys.forEach((key) => terms.add(key));
  const map: Array<[string, string[]]> = [
    ["绿", ["green", "leaf", "moss", "tea"]], ["茶", ["tea", "green"]], ["木", ["wood", "cedar", "sandal", "vetiver"]],
    ["暖", ["amber", "vanilla", "balsam", "sandal"]], ["花", ["floral", "flower", "rose", "jasmine", "orange flower"]],
    ["果", ["fruit", "orange", "mandarin", "peach"]], ["咖啡", ["coffee", "cappuccino"]], ["水", ["marine", "water", "ozone"]],
    ["甜", ["vanilla", "fruit", "sweet", "maltol"]], ["夜", ["white flower", "musk", "iris"]],
  ];
  map.forEach(([source, targets]) => { if (text.includes(source)) targets.forEach((term) => terms.add(term)); });
  return Array.from(terms).filter((term) => term.length > 1);
}

function chooseArchiveFormula(input: Record<string, unknown>, id: string) {
  if (!archive.length) return null;
  const text = inputText(input);
  const profile = chooseProfile(text);
  const terms = queryTerms(text, profile);
  const ranked = archive.map((formula) => {
    const corpus = archiveSearchText(formula);
    const score = terms.reduce((total, term) => total + (corpus.includes(term) ? 1 : 0), 0)
      + (formula.formula_type === "ACCORD" ? 0.2 : 0)
      + (formula.ingredients?.length || 0) / 1000;
    return { formula, score };
  }).sort((a, b) => b.score - a.score);
  const bestScore = ranked[0]?.score || 0;
  const pool = bestScore > 0 ? ranked.filter((item) => item.score >= bestScore - 0.45).slice(0, 14) : ranked;
  return pool[hash(`${id}:${text}`) % Math.max(pool.length, 1)]?.formula || null;
}

function componentsFrom(formula: ArchiveFormula | null) {
  return (formula?.ingredients || []).map((ingredient) => ({
    material: cleanText(ingredient.source_name, 100) || "未命名原料",
    ratio: Math.round(Number(ingredient.normalized_percentage || 0) * 100) / 100,
    role: cleanText(ingredient.role, 40) || "档案原始标注",
  })).filter((component) => component.ratio >= 0);
}

function archiveDisplayName(formula: ArchiveFormula | null) {
  if (!formula) return "基础气味档案";
  const kind: Record<string, string> = {
    ACCORD: "香气结构档案",
    SUPPLIER_APPLICATION_FORMULA: "应用配方档案",
    PATENT_EXAMPLE: "专利示例档案",
    HISTORICAL_FORMULA: "历史配方档案",
  };
  const prefix = kind[formula.formula_type || ""] || "配方档案";
  return `${prefix} · ${formula.formula_id.slice(0, 18)}`;
}

function imagePrompt(profile: typeof PROFILES[number], formula: ArchiveFormula | null, name: string) {
  const archiveName = cleanText(formula?.formula_name, 120) || name;
  return [
    "Use case: product-mockup",
    "Asset type: vertical 4:5 fragrance archive image for a premium mobile web result page",
    `Primary request: a high-end editorial perfume still life for ${name}, inspired by ${archiveName}`,
    `Scene/backdrop: ${profile.visualTone}, quiet contemporary Chinese sensibility, natural imperfect reflections`,
    "Subject: an unbranded clear glass perfume bottle and tactile paper archive card",
    "Style/medium: analog editorial photography, refined and realistic, restrained luxury",
    "Composition/framing: portrait composition with open negative space in the upper half for interface copy",
    "Lighting/mood: directional sunlight, soft shadow, subtle film grain",
    "Constraints: no people, no letters, no logos, no packaging text, no watermark, no neon, no glossy 3D render",
  ].join("\n");
}

function buildRecommendation(mode: ScentMode, input: Record<string, unknown>, seed = uuidv4()): ScentRecommendation {
  const text = inputText(input);
  const profile = chooseProfile(text);
  const formula = chooseArchiveFormula(input, seed);
  const components = componentsFrom(formula);
  const id = `scent_${uuidv4().replace(/-/g, "").slice(0, 18)}`;
  const displayName = DISPLAY_NAMES[hash(`${seed}:${formula?.formula_id || text}`) % DISPLAY_NAMES.length];
  const hasRichInput = Object.keys(previewInput(input)).length >= 2;
  const source = cleanText(formula?.author, 80) || cleanText(formula?.formula_type, 80) || "配方档案资料库";
  return {
    id,
    mode,
    name: displayName,
    productLabel: profile.label,
    summary: profile.summary,
    story: profile.story,
    sourceSummary: buildSourceSummary(mode, input),
    notes: { top: [...profile.notes.top], heart: [...profile.notes.heart], base: [...profile.notes.base] },
    signals: [...profile.signals],
    confidence: hasRichInput ? 0.84 : 0.72,
    engine: "archive-simulation",
    createdAt: now(),
    inputPreview: previewInput(input),
    formula: {
      formulaId: formula?.formula_id || "ARCHIVE-FALLBACK",
      displayName: archiveDisplayName(formula),
      formulaName: cleanText(formula?.formula_name, 160) || "基础气味档案",
      formulaType: cleanText(formula?.formula_type, 60) || "ARCHIVE_REFERENCE",
      source,
      components,
      physicalValidation: Boolean(formula?.physical_validation),
      safetyNotice: "此配方档案用于体验版匹配与信息展示，尚未完成原料可得性、IFRA 限制、稳定性及实体打样验证，不能直接用于生产。",
    },
    visual: {
      imageKey: `archive-${hash(formula?.formula_id || seed).toString(36)}`,
      prompt: imagePrompt(profile, formula, displayName),
    },
    generation: {
      label: "配方档案体验版",
      disclaimer: "当前结果由输入线索与配方档案模拟匹配生成，不等同于真实生产配方或安全结论。",
    },
  };
}

function durationFor(id: string) {
  if (process.env.SCENT_ANALYSIS_TEST_MODE === "true") return 700;
  return 35_000 + (hash(id) % 10_001);
}

function progressFor(job: ScentAnalysisJob) {
  if (job.status === "complete") return 1;
  const elapsed = Math.max(0, Date.now() - new Date(job.startedAt).getTime());
  return Math.min(0.97, elapsed / job.durationMs);
}

function resolveJob(job: ScentAnalysisJob) {
  if (job.status === "complete" || job.status === "failed") return job;
  if (Date.now() < new Date(job.startedAt).getTime() + job.durationMs) {
    job.status = "analyzing";
    return job;
  }
  try {
    const recommendation = buildRecommendation(job.mode, job.input, job.id);
    recommendations.set(recommendation.id, recommendation);
    saveRecommendations();
    job.status = "complete";
    job.recommendationId = recommendation.id;
    saveJobs();
  } catch (error) {
    job.status = "failed";
    job.error = "配方档案暂时无法完成匹配";
    console.error("[Scent] Failed to resolve analysis job:", error);
    saveJobs();
  }
  return job;
}

function jobView(job: ScentAnalysisJob) {
  resolveJob(job);
  const progress = progressFor(job);
  const currentStage = job.status === "complete" ? ANALYSIS_STAGES.length - 1 : Math.min(ANALYSIS_STAGES.length - 1, Math.floor(progress * ANALYSIS_STAGES.length));
  const remainingMs = job.status === "complete" ? 0 : Math.max(0, job.durationMs - (Date.now() - new Date(job.startedAt).getTime()));
  return {
    id: job.id,
    mode: job.mode,
    status: job.status,
    progress: Math.round((job.status === "complete" ? 1 : progress) * 100),
    etaSeconds: Math.ceil(remainingMs / 1000),
    stages: ANALYSIS_STAGES.map((stage, index) => ({ ...stage, state: index < currentStage ? "complete" : index === currentStage ? "active" : "pending" })),
    recommendationId: job.recommendationId,
    error: job.error,
    generation: { label: "配方档案体验版", disclaimer: "当前为输入线索与配方档案的模拟匹配，不代表生产级调香结论。" },
  };
}

function validMode(value: unknown): value is ScentMode {
  return value === "passive" || value === "description" || value === "formula";
}

export function getRecommendation(id: string) {
  return recommendations.get(id);
}

export function listRecommendations() {
  return Array.from(recommendations.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface RecommendationFormulaSnapshot {
  name: string;
  components: FormulaComponent[];
}

export interface InternalFormulaSnapshot {
  formulaId: string;
  displayName: string;
  formulaName: string;
  formulaType: string;
  source: string;
  components: FormulaComponent[];
  physicalValidation: boolean;
  safetyNotice: string;
}

/**
 * Old recommendation records only contained the narrative result. They remain valid
 * customer records, so an order resolves a deterministic archive formula at purchase
 * time and stores that result on the order. New records already carry the source
 * formula selected during analysis.
 */
export function recommendationFormulaSnapshot(recommendation: ScentRecommendation): RecommendationFormulaSnapshot {
  const internal = recommendationInternalFormulaSnapshot(recommendation);
  const components = internal.components;
  return {
    name: cleanText(internal.formulaName, 160) || "专属气味配方",
    components: components.length ? components : [{ material: "档案匹配原料", ratio: 100, role: "基础结构" }],
  };
}

export function recommendationInternalFormulaSnapshot(recommendation: ScentRecommendation): InternalFormulaSnapshot {
  const embedded = recommendation.formula as ScentRecommendation["formula"] | undefined;
  if (embedded?.components?.length) {
    return {
      formulaId: cleanText(embedded.formulaId, 100) || "ARCHIVE-EMBEDDED",
      displayName: cleanText(embedded.displayName, 160) || "专属气味配方",
      formulaName: cleanText(embedded.formulaName || embedded.displayName, 160) || "专属气味配方",
      formulaType: cleanText(embedded.formulaType, 80) || "ARCHIVE_REFERENCE",
      source: cleanText(embedded.source, 120) || "配方档案资料库",
      components: embedded.components.map((component) => ({
        material: cleanText(component.material, 100) || "未命名原料",
        ratio: Number.isFinite(Number(component.ratio)) ? Math.round(Number(component.ratio) * 100) / 100 : 0,
        role: cleanText(component.role, 40) || "配方组成",
      })),
      physicalValidation: Boolean(embedded.physicalValidation),
      safetyNotice: cleanText(embedded.safetyNotice, 1000) || "请遵循原料供应商及适用地区的安全规范。",
    };
  }
  const legacyText = [
    recommendation.name,
    recommendation.productLabel,
    recommendation.summary,
    recommendation.story,
    ...(recommendation.notes?.top || []),
    ...(recommendation.notes?.heart || []),
    ...(recommendation.notes?.base || []),
    ...(recommendation.signals || []),
  ].filter(Boolean).join(" ");
  const archived = chooseArchiveFormula({ description: legacyText }, recommendation.id);
  return {
    formulaId: cleanText(archived?.formula_id, 100) || "ARCHIVE-FALLBACK",
    displayName: archiveDisplayName(archived),
    formulaName: cleanText(archived?.formula_name, 160) || "专属气味配方",
    formulaType: cleanText(archived?.formula_type, 80) || "ARCHIVE_REFERENCE",
    source: cleanText(archived?.author, 120) || cleanText(archived?.formula_type, 120) || "配方档案资料库",
    components: componentsFrom(archived),
    physicalValidation: Boolean(archived?.physical_validation),
    safetyNotice: "此配方档案用于体验版匹配与人工交付，尚未完成原料可得性、IFRA 限制、稳定性及实体打样验证，不能直接用于生产。",
  };
}

/**
 * Customer-facing recommendation projection. Formula archive metadata is deliberately
 * omitted here; the server keeps the complete record for order snapshots/admin only.
 */
export function publicRecommendationView(recommendation: ScentRecommendation) {
  return {
    id: recommendation.id,
    mode: recommendation.mode,
    name: recommendation.name,
    productLabel: recommendation.productLabel,
    summary: recommendation.summary,
    story: recommendation.story,
    sourceSummary: recommendation.sourceSummary,
    notes: recommendation.notes || { top: [], heart: [], base: [] },
    signals: recommendation.signals || [],
    createdAt: recommendation.createdAt,
    formulaStatus: "locked" as const,
    // The generation prompt may contain archive metadata. Public clients only need
    // a stable visual key; prompts remain an internal production asset.
    visual: { imageKey: recommendation.visual?.imageKey || "archive-legacy" },
    generation: recommendation.generation || { label: "配方档案体验版", disclaimer: "当前结果由输入线索与配方档案模拟匹配生成，不等同于真实生产配方或安全结论。" },
  };
}

function adminRecommendationView(recommendation: ScentRecommendation) {
  return { ...recommendation };
}

export function registerScentRoutes(app: Express) {
  app.post("/api/scent/jobs", (req: Request, res: Response) => {
    const mode = req.body?.mode as ScentMode;
    if (!validMode(mode) || mode === "formula") return res.status(400).json({ error: "当前只开放被动式与感受描述式" });
    const input = (req.body?.input && typeof req.body.input === "object" ? req.body.input : {}) as Record<string, unknown>;
    if (!Object.keys(previewInput(input)).length) return res.status(400).json({ error: "请先提供图片、文件、文字或文化意象" });
    const id = `job_${uuidv4().replace(/-/g, "").slice(0, 20)}`;
    const startedAt = now();
    const job: ScentAnalysisJob = { id, mode, status: "queued", createdAt: startedAt, startedAt, durationMs: durationFor(id), input, inputPreview: previewInput(input) };
    jobs.set(id, job);
    saveJobs();
    return res.status(202).json({ job: jobView(job) });
  });

  app.get("/api/scent/jobs/:id", (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: "分析任务不存在" });
    return res.json({ job: jobView(job) });
  });

  // Compatibility endpoint for existing integrations. New product screens use the timed job API above.
  app.post("/api/scent/analyze", (req: Request, res: Response) => {
    const mode = req.body?.mode as ScentMode;
    if (!validMode(mode) || mode === "formula") return res.status(400).json({ error: "当前只开放被动式与感受描述式" });
    const input = (req.body?.input && typeof req.body.input === "object" ? req.body.input : {}) as Record<string, unknown>;
    if (!Object.keys(previewInput(input)).length) return res.status(400).json({ error: "请先提供图片、文件、文字或文化意象" });
    const recommendation = buildRecommendation(mode, input);
    recommendations.set(recommendation.id, recommendation);
    saveRecommendations();
    return res.status(201).json({ recommendation: publicRecommendationView(recommendation), analysis: { status: "complete", label: "配方档案体验版生成完成" } });
  });

  app.get("/api/scent/recommendations/:id", (req, res) => {
    const recommendation = getRecommendation(req.params.id);
    if (!recommendation) return res.status(404).json({ error: "气味推荐不存在" });
    return res.json({ recommendation: publicRecommendationView(recommendation) });
  });

  app.get("/api/admin/overview", requireAdmin, (_req, res) => {
    const recs = listRecommendations();
    const orders = listPaymentOrders();
    return res.json({
      mode: "archive-simulation",
      note: "当前结果基于配方档案体验匹配；生产和安全验证需要由专业调香团队另行完成。",
      stats: {
        recommendations: recs.length,
        orders: orders.length,
        paidOrders: orders.filter((order) => order.status === "PAID").length,
        pendingOrders: orders.filter((order) => order.status === "PENDING" || order.status === "PAYING").length,
        fulfillableOrders: orders.filter((order) => order.fulfillmentStatus === "TO_FULFILL").length,
      },
      recommendations: recs.slice(0, 30).map(adminRecommendationView),
      orders: orders.slice(0, 50),
    });
  });
}
