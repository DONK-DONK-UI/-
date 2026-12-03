import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as uuidv4 } from "uuid";
import type { Express, Request, Response } from "express";
import { getRecommendation, recommendationInternalFormulaSnapshot } from "./scent.js";
import { requireAdmin } from "./admin-auth.js";
import { publicRecord as publicCertificate, sealedRecord as sealedCertificate } from "./certificate-store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ORDER_FILE = process.env.PRESALE_FILE?.trim() || path.join(__dirname, "..", "data", "presale-orders.json");
const LOOKUP_COOKIE = "sunshine_order_access";
const LOOKUP_TTL_MS = 15 * 60 * 1000;
const EXPIRY_MS = 24 * 60 * 60 * 1000;
const LOOKUP_WINDOW_MS = 15 * 60 * 1000;
const LOOKUP_MAX_ATTEMPTS = 8;
const LOOKUP_IP_MAX_ATTEMPTS = 40;
const RANDOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type PresaleStatus = "PENDING_REVIEW" | "EXPIRED" | "RELEASED" | "CANCELLED";
export type ContactType = "email" | "phone";

export interface DeliveryComponent {
  material: string;
  ratio: number;
  role?: string;
}

export interface DeliveryFormula {
  name: string;
  components: DeliveryComponent[];
  instructions: string;
  safetyNotice: string;
}

export interface OriginalFormulaSnapshot {
  formulaId: string;
  displayName: string;
  formulaName: string;
  formulaType: string;
  source: string;
  components: DeliveryComponent[];
  physicalValidation: boolean;
  safetyNotice: string;
}

export interface PresaleOrder {
  id: string;
  orderNumber: string;
  productId: "formula-presale";
  productName: "专属配方预售";
  amountCents: 500;
  status: PresaleStatus;
  contact: string;
  contactType: ContactType;
  passwordSalt: string;
  passwordHash: string;
  recommendationId: string;
  /** 关联的气味凭证编号（新链路）。旧订单可能没有。 */
  certificateId?: string;
  /** 凭证快照 —— 这是交付给客户的东西。不含任何配方内容。 */
  certificateSnapshot?: CertificateSnapshot;
  originalFormulaSnapshot: OriginalFormulaSnapshot;
  formulaSnapshot: DeliveryFormula;
  deliveryCopy: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  releasedAt?: string;
  releasedBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

/**
 * 交付给客户的凭证快照。
 *
 * 产品约定：付款买到的是「这份气味的归属」，不是配方本身。
 * 因此快照里刻意不含原料名与比例 —— 只有编号、指纹和气味画像。
 * 配方始终留在服务端 originalFormulaSnapshot / formulaSnapshot，
 * 仅在 adminView 中可见。
 */
export interface CertificateSnapshot {
  certificateId: string;
  displayCode: string;
  formulaFingerprint: string;
  issuedAt: string;
  materialCount: number;
  inputType: string;
  feelingProfile: Array<{ label: string; high: string[]; low: string[]; intensity: number }>;
  structureSummary: Record<string, number>;
}

type LookupAttempt = { count: number; resetAt: number };
const lookupAttempts = new Map<string, LookupAttempt>();
const lookupIpAttempts = new Map<string, LookupAttempt>();
let orders = new Map<string, PresaleOrder>();
let runtimeLookupSecret = "";

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function ensureDataDir() {
  fs.mkdirSync(path.dirname(ORDER_FILE), { recursive: true });
}

function now() {
  return new Date().toISOString();
}

function clean(value: unknown, max = 240) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function normalizeContact(value: unknown) {
  return clean(value, 160).replace(/[\s-]/g, "").toLowerCase();
}

function contactType(value: string): ContactType | null {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "email";
  if (/^(?:\+?86)?1\d{10}$/.test(value)) return "phone";
  return null;
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9]{6,20}$/.test(value);
}

function hashPassword(password: string, salt: Buffer) {
  return crypto.scryptSync(password, salt, 32).toString("hex");
}

function passwordMatches(order: PresaleOrder, password: unknown) {
  if (typeof password !== "string") return false;
  try {
    const actual = Buffer.from(hashPassword(password, Buffer.from(order.passwordSalt, "base64url")), "hex");
    const expected = Buffer.from(order.passwordHash, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function randomCode(length: number) {
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (byte) => RANDOM_ALPHABET[byte % RANDOM_ALPHABET.length]).join("");
}

function uniqueOrderNumber() {
  const date = new Date();
  const day = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  let candidate = "";
  do candidate = `SP-${day}-${randomCode(6)}`; while (Array.from(orders.values()).some((order) => order.orderNumber === candidate));
  return candidate;
}

function deliveryFormula(original: OriginalFormulaSnapshot): DeliveryFormula {
  const components = original.components.map((item) => ({
    material: clean(item.material, 100) || "未命名原料",
    ratio: Number.isFinite(Number(item.ratio)) ? Math.round(Number(item.ratio) * 100) / 100 : 0,
    role: clean(item.role, 40) || undefined,
  }));
  return {
    name: clean(original.formulaName, 160) || "专属气味配方",
    components,
    instructions: "本配方为预售交付稿。请按调香师后续说明进行稀释、试香与保存，首次使用前先做皮肤小面积测试。",
    safetyNotice: "仅供香氛创作与体验使用。请遵循原料供应商及适用地区的安全规范，不可直接用于皮肤或食品；如有不适请立即停止使用。",
  };
}

function deliveryCopy(formula: DeliveryFormula) {
  const lines = [
    `阳光调香师｜${formula.name}`,
    "",
    "原料与比例：",
    ...(formula.components.length
      ? formula.components.map((item) => `- ${item.material}：${item.ratio}%${item.role ? `（${item.role}）` : ""}`)
      : ["- 暂无可展示的原料比例，请联系调香师补充"]),
    "",
    `使用说明：${formula.instructions}`,
    `安全提示：${formula.safetyNotice}`,
  ];
  return lines.join("\n");
}

/**
 * 凭证交付文案 —— 客户拿到的交付物。
 *
 * 与 deliveryCopy 不同：这里**不含任何原料名或比例**。
 * 客户拥有的是这份气味及其编号，配方内容不随交付转移。
 */
function certificateCopy(cert: CertificateSnapshot) {
  const lines = [
    `阳光调香师｜气味凭证`,
    "",
    `凭证编号：${cert.displayCode}`,
    `完整编号：${cert.certificateId}`,
    `配方指纹：${cert.formulaFingerprint}`,
    `签发时间：${cert.issuedAt}`,
    `来源：${cert.inputType === "IMAGE" ? "图像转译" : "文字描述"}`,
    `原料数量：${cert.materialCount} 种`,
    "",
    "气味画像：",
    ...cert.feelingProfile
      .filter((g) => g.high.length || g.low.length)
      .map((g) => `- ${g.label}：${g.high.length ? g.high.join("、") : "—"}${g.low.length ? `（克制 ${g.low.join("、")}）` : ""}`),
    "",
    "结构分布：",
    ...Object.entries(cert.structureSummary).map(([role, n]) => `- ${ROLE_LABEL_CN[role] ?? role} × ${n}`),
    "",
    "说明：本凭证证明该配方的存在与归属。原料与配比属于保密内容，不随凭证交付。",
  ];
  return lines.join("\n");
}

const ROLE_LABEL_CN: Record<string, string> = {
  CORE: "主香",
  SUPPORT: "辅香",
  BRIDGE: "衔接",
  MODIFIER: "修饰",
  BASE_SUPPORT: "定香",
  TRACE_EFFECT: "点缀",
};

/**
 * 构造交付给客户的凭证快照。
 *
 * 刻意只取编号、指纹、气味画像与结构数量 —— 任何原料名或比例都不进入这个结构。
 * 这样即使前端或日志泄露 fast snapshot，也不会泄露配方。
 */
function buildCertificateSnapshot(input: {
  certificateId?: unknown;
  displayCode?: unknown;
  formulaFingerprint?: unknown;
  issuedAt?: unknown;
  inputType?: unknown;
  materialCount?: unknown;
  feelingProfile?: unknown;
  structureSummary?: unknown;
}): CertificateSnapshot | undefined {
  const certificateId = clean(input.certificateId, 64);
  if (!certificateId) return undefined;

  const profile = Array.isArray(input.feelingProfile)
    ? input.feelingProfile
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
        .map((g) => ({
          label: clean(g.label, 24),
          high: Array.isArray(g.high) ? g.high.map((x) => clean(x, 24)).filter(Boolean).slice(0, 8) : [],
          low: Array.isArray(g.low) ? g.low.map((x) => clean(x, 24)).filter(Boolean).slice(0, 8) : [],
          intensity: Number.isFinite(Number(g.intensity)) ? Number(g.intensity) : 0,
        }))
        .filter((g) => g.label)
    : [];

  const structure: Record<string, number> = {};
  if (input.structureSummary && typeof input.structureSummary === "object") {
    for (const [role, n] of Object.entries(input.structureSummary as Record<string, unknown>)) {
      const key = clean(role, 24);
      if (key && Number.isFinite(Number(n))) structure[key] = Number(n);
    }
  }

  return {
    certificateId,
    displayCode: clean(input.displayCode, 32) || certificateId.slice(0, 12),
    formulaFingerprint: clean(input.formulaFingerprint, 64),
    issuedAt: clean(input.issuedAt, 40) || now(),
    materialCount: Number.isFinite(Number(input.materialCount)) ? Number(input.materialCount) : 0,
    inputType: clean(input.inputType, 16) || "TEXT",
    feelingProfile: profile,
    structureSummary: structure,
  };
}

function normalizeOrder(value: unknown): PresaleOrder | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const status = ["PENDING_REVIEW", "EXPIRED", "RELEASED", "CANCELLED"].includes(String(raw.status))
    ? raw.status as PresaleStatus
    : "PENDING_REVIEW";
  const formula = raw.formulaSnapshot && typeof raw.formulaSnapshot === "object" ? raw.formulaSnapshot as Record<string, unknown> : {};
  const components = Array.isArray(formula.components)
    ? formula.components.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")).map((item) => ({
      material: clean(item.material, 100) || "未命名原料",
      ratio: Number.isFinite(Number(item.ratio)) ? Number(item.ratio) : 0,
      role: clean(item.role, 40) || undefined,
    }))
    : [];
  const normalizedFormula: DeliveryFormula = {
    name: clean(formula.name, 160) || "专属气味配方",
    components,
    instructions: clean(formula.instructions, 800) || "请按调香师后续说明进行稀释、试香与保存。",
    safetyNotice: clean(formula.safetyNotice, 1000) || "请遵循原料供应商及适用地区的安全规范。",
  };
  const original = raw.originalFormulaSnapshot && typeof raw.originalFormulaSnapshot === "object" ? raw.originalFormulaSnapshot as Record<string, unknown> : {};
  const originalComponents = Array.isArray(original.components)
    ? original.components.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")).map((item) => ({
      material: clean(item.material, 100) || "未命名原料",
      ratio: Number.isFinite(Number(item.ratio)) ? Number(item.ratio) : 0,
      role: clean(item.role, 40) || undefined,
    }))
    : normalizedFormula.components;
  if (!raw.id || !raw.orderNumber || !raw.passwordSalt || !raw.passwordHash || !raw.recommendationId) return null;
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : now();
  const expiresAt = typeof raw.expiresAt === "string" ? raw.expiresAt : new Date(new Date(createdAt).getTime() + EXPIRY_MS).toISOString();
  const contact = normalizeContact(raw.contact);
  const type = raw.contactType === "email" || raw.contactType === "phone" ? raw.contactType : contactType(contact);
  if (!type) return null;
  // 凭证快照：从磁盘恢复时同样只保留允许交付的字段。
  const certRaw = raw.certificateSnapshot && typeof raw.certificateSnapshot === "object"
    ? raw.certificateSnapshot as Record<string, unknown>
    : undefined;
  const certificateSnapshot = certRaw ? buildCertificateSnapshot({
    certificateId: certRaw.certificateId,
    displayCode: certRaw.displayCode,
    formulaFingerprint: certRaw.formulaFingerprint,
    issuedAt: certRaw.issuedAt,
    inputType: certRaw.inputType,
    materialCount: certRaw.materialCount,
    feelingProfile: certRaw.feelingProfile,
    structureSummary: certRaw.structureSummary,
  }) : undefined;
  return {
    id: String(raw.id),
    orderNumber: String(raw.orderNumber),
    productId: "formula-presale",
    productName: "专属配方预售",
    amountCents: 500,
    status,
    contact,
    contactType: type,
    passwordSalt: String(raw.passwordSalt),
    passwordHash: String(raw.passwordHash),
    recommendationId: String(raw.recommendationId),
    certificateId: certificateSnapshot?.certificateId
      ?? (typeof raw.certificateId === "string" ? raw.certificateId : undefined),
    certificateSnapshot,
    originalFormulaSnapshot: {
      formulaId: clean(original.formulaId, 100) || "ARCHIVE-FALLBACK",
      displayName: clean(original.displayName, 160) || normalizedFormula.name,
      formulaName: clean(original.formulaName, 160) || normalizedFormula.name,
      formulaType: clean(original.formulaType, 80) || "ARCHIVE_REFERENCE",
      source: clean(original.source, 120) || "配方档案资料库",
      components: originalComponents,
      physicalValidation: Boolean(original.physicalValidation),
      safetyNotice: clean(original.safetyNotice, 1000) || normalizedFormula.safetyNotice,
    },
    formulaSnapshot: normalizedFormula,
    deliveryCopy: clean(raw.deliveryCopy, 12000) || deliveryCopy(normalizedFormula),
    createdAt,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : createdAt,
    expiresAt,
    releasedAt: typeof raw.releasedAt === "string" ? raw.releasedAt : undefined,
    releasedBy: typeof raw.releasedBy === "string" ? raw.releasedBy : undefined,
    cancelledAt: typeof raw.cancelledAt === "string" ? raw.cancelledAt : undefined,
    cancelReason: typeof raw.cancelReason === "string" ? raw.cancelReason : undefined,
  };
}

function loadOrders() {
  try {
    ensureDataDir();
    if (!fs.existsSync(ORDER_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(ORDER_FILE, "utf8"));
    const values = Array.isArray(raw) ? raw : Object.values(raw as Record<string, unknown>);
    const loaded = values.map(normalizeOrder).filter((order): order is PresaleOrder => Boolean(order));
    orders = new Map(loaded.map((order) => [order.id, order]));
  } catch (error) {
    console.error("[Presale] Failed to load orders:", error);
  }
}

function saveOrders() {
  try {
    ensureDataDir();
    const temporary = `${ORDER_FILE}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(Object.fromEntries(orders), null, 2), "utf8");
    fs.renameSync(temporary, ORDER_FILE);
  } catch (error) {
    console.error("[Presale] Failed to persist orders:", error);
  }
}

function secret() {
  if (!runtimeLookupSecret) runtimeLookupSecret = env("ORDER_LOOKUP_SECRET") || env("ADMIN_SESSION_SECRET") || crypto.randomBytes(32).toString("hex");
  return runtimeLookupSecret;
}

function sign(value: string) {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return ["", ""];
    try { return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())]; } catch { return ["", ""]; }
  }).filter(([name]) => name));
}

function issueLookupCookie(req: Request, res: Response, order: PresaleOrder) {
  const payload = Buffer.from(JSON.stringify({ orderId: order.id, expiresAt: Date.now() + LOOKUP_TTL_MS, nonce: randomCode(12) })).toString("base64url");
  res.cookie(LOOKUP_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    // The normal domain reaches the app through HTTPS. During temporary IP
    // access, browsers reject Secure cookies on plain HTTP, so mirror the
    // actual request protocol while retaining HttpOnly and SameSite controls.
    secure: req.secure,
    maxAge: LOOKUP_TTL_MS,
    path: "/",
  });
}

function sessionOrder(req: Request) {
  const token = parseCookies(req.headers.cookie)[LOOKUP_COOKIE];
  if (!token) return undefined;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return undefined;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return undefined;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data?.orderId !== "string" || typeof data?.expiresAt !== "number" || data.expiresAt <= Date.now()) return undefined;
    return orders.get(data.orderId);
  } catch {
    return undefined;
  }
}

function clientIp(req: Request) {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
}

function clientKey(req: Request, identifier: string) {
  // Keep a per-credential bucket for targeted guessing and a separate source
  // bucket below for broad spray attempts that rotate order numbers.
  return `${clientIp(req)}:${identifier.slice(0, 160)}`;
}

function lookupAllowed(req: Request, identifier: string) {
  const currentTime = Date.now();
  const credentialRecord = lookupAttempts.get(clientKey(req, identifier));
  const ipRecord = lookupIpAttempts.get(clientIp(req));
  const credentialAllowed = !credentialRecord || credentialRecord.resetAt <= currentTime || credentialRecord.count < LOOKUP_MAX_ATTEMPTS;
  const ipAllowed = !ipRecord || ipRecord.resetAt <= currentTime || ipRecord.count < LOOKUP_IP_MAX_ATTEMPTS;
  return credentialAllowed && ipAllowed;
}

function lookupFailure(req: Request, identifier: string) {
  const currentTime = Date.now();
  const credentialKey = clientKey(req, identifier);
  const credentialRecord = lookupAttempts.get(credentialKey);
  if (!credentialRecord || credentialRecord.resetAt <= currentTime) lookupAttempts.set(credentialKey, { count: 1, resetAt: currentTime + LOOKUP_WINDOW_MS });
  else lookupAttempts.set(credentialKey, { count: credentialRecord.count + 1, resetAt: credentialRecord.resetAt });
  const ipKey = clientIp(req);
  const ipRecord = lookupIpAttempts.get(ipKey);
  if (!ipRecord || ipRecord.resetAt <= currentTime) lookupIpAttempts.set(ipKey, { count: 1, resetAt: currentTime + LOOKUP_WINDOW_MS });
  else lookupIpAttempts.set(ipKey, { count: ipRecord.count + 1, resetAt: ipRecord.resetAt });
}

function clearLookupFailures(req: Request, identifier: string) {
  lookupAttempts.delete(clientKey(req, identifier));
}

function statusFor(order: PresaleOrder): PresaleStatus {
  if (order.status === "PENDING_REVIEW" && Date.now() > new Date(order.expiresAt).getTime()) {
    order.status = "EXPIRED";
    order.updatedAt = now();
    saveOrders();
  }
  return order.status;
}

const STATUS_LABEL: Record<PresaleStatus, string> = {
  PENDING_REVIEW: "待人工核款",
  EXPIRED: "已超时",
  RELEASED: "已放行",
  CANCELLED: "已取消",
};

function maskedContact(order: PresaleOrder) {
  if (order.contactType === "email") {
    const [name, domain] = order.contact.split("@");
    return `${(name || "").slice(0, 2)}${name && name.length > 2 ? "***" : ""}@${domain || ""}`;
  }
  return `${order.contact.slice(0, 3)}****${order.contact.slice(-4)}`;
}

function publicView(order: PresaleOrder) {
  const status = statusFor(order);
  // 产品约定：付款后交付「气味凭证」，不交付配方。
  // delivery 字段对外已移除 —— 配方只在 adminView 中出现。
  return {
    orderNumber: order.orderNumber,
    productName: order.productName,
    amount: order.amountCents / 100,
    amountText: "¥5.00",
    status,
    statusLabel: STATUS_LABEL[status],
    contact: maskedContact(order),
    contactType: order.contactType,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    expiresAt: order.expiresAt,
    releasedAt: order.releasedAt,
    paymentInstruction: status === "EXPIRED"
      ? "付款沟通期已结束。如你已完成付款，请在企业微信中提供订单号，我们仍可人工核款并放行。"
      : status === "CANCELLED"
        ? "该订单已由管理员关闭，请勿继续付款。如需继续，请重新完成一次气味分析并创建新订单。"
        : "请添加企业微信，发送订单号并完成人工付款。核款后，我们会在订单内签发气味凭证。",
    enterpriseWechatPoster: "/brand/enterprise-wechat-poster.jpg",
    // 交付物：凭证（编号 + 指纹 + 气味画像），不含配方
    certificate: status === "RELEASED" ? (order.certificateSnapshot ?? null) : null,
    certificateCopy: status === "RELEASED" && order.certificateSnapshot
      ? certificateCopy(order.certificateSnapshot)
      : undefined,
    disclosure: {
      formulaDelivered: false,
      statement: "配方内容不随订单交付。你拥有的是这份气味的凭证与编号。",
    },
  };
}

function adminView(order: PresaleOrder) {
  const status = statusFor(order);
  // 管理端保留完整配方，供调香师复核与实物制作。
  return {
    ...publicView(order),
    id: order.id,
    orderNumber: order.orderNumber,
    contactRaw: order.contact,
    recommendationId: order.recommendationId,
    certificateId: order.certificateId,
    originalFormulaSnapshot: order.originalFormulaSnapshot,
    formulaSnapshot: order.formulaSnapshot,
    deliveryCopy: order.deliveryCopy,
    releasedBy: order.releasedBy,
    cancelReason: order.cancelReason,
  };
}

function findOrder(identifier: string) {
  const value = identifier.trim();
  return Array.from(orders.values()).find((order) => order.orderNumber === value || order.contact === normalizeContact(value));
}

export function listPresaleOrders() {
  return Array.from(orders.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

loadOrders();

export function registerPresaleRoutes(app: Express) {
  app.get("/api/presale/catalog", (_req, res) => {
    res.json({
      product: { id: "formula-presale", name: "专属配方预售", amount: 5, amountText: "¥5.00", detail: "一次分析与一份完整配方交付稿" },
      currency: "CNY",
      expiresInHours: 24,
      enterpriseWechatPoster: "/brand/enterprise-wechat-poster.jpg",
      paymentMode: "manual",
    });
  });

  app.post("/api/presale/orders", (req: Request, res: Response) => {
    const recommendationId = clean(req.body?.recommendationId, 120);
    const certificateId = clean(req.body?.certificateId, 64);
    const recommendation = recommendationId ? getRecommendation(recommendationId) : undefined;
    // 新链路：以凭证为准。凭证由 certificate-store 保管，配方在其中封存。
    const cert = certificateId ? publicCertificate(certificateId) : undefined;
    const sealed = certificateId ? sealedCertificate(certificateId) : undefined;
    if (!recommendation && !cert) return res.status(400).json({ error: "请先完成一次气味分析" });
    const contact = normalizeContact(req.body?.contact);
    const type = contactType(contact);
    const password = req.body?.password;
    const confirmation = req.body?.passwordConfirmation;
    if (!type) return res.status(400).json({ error: "请填写有效的邮箱或手机号" });
    if (!validPassword(password) || password !== confirmation) return res.status(400).json({ error: "订单密码需为 6 至 20 位字母数字，且两次输入一致" });
    const createdAt = now();

    // 配方：优先从凭证的封存字段取；旧链路回退到档案配方。
    // 无论哪条路径，它都只写入服务端字段，不进入 publicView。
    const internalFormula = sealed
      ? {
          formulaId: cert?.architectureRef ?? "CERTIFICATE",
          displayName: cert?.displayCode ? `气味凭证 ${cert.displayCode}` : "专属气味配方",
          formulaName: cert?.displayCode ? `气味凭证 ${cert.displayCode}` : "专属气味配方",
          formulaType: "ENGINE_RESEARCH_FORMULA",
          source: "林缘感觉画像 + 配比求解",
          components: sealed.ingredients.map((i) => ({
            material: i.name,
            ratio: i.percentage,
            role: i.role,
          })),
          physicalValidation: false,
          safetyNotice: "研究级配方，未经实物与安全验证。",
        }
      : recommendationInternalFormulaSnapshot(recommendation!);

    const originalFormulaSnapshot: OriginalFormulaSnapshot = {
      ...internalFormula,
      components: internalFormula.components.map((item) => ({
        material: clean(item.material, 100) || "未命名原料",
        ratio: Number.isFinite(Number(item.ratio)) ? Math.round(Number(item.ratio) * 100) / 100 : 0,
        role: clean(item.role, 40) || undefined,
      })),
    };
    const formulaSnapshot = deliveryFormula(originalFormulaSnapshot);
    // 凭证快照：客户实际拿到的东西。不含任何原料名或比例。
    const certificateSnapshot = cert
      ? buildCertificateSnapshot({
          certificateId: cert.certificateId,
          displayCode: cert.displayCode,
          formulaFingerprint: cert.formulaFingerprint,
          issuedAt: cert.issuedAt,
          inputType: cert.inputType,
          materialCount: cert.materialCount,
          feelingProfile: cert.feelingProfile,
          structureSummary: cert.structureSummary,
        })
      : undefined;
    const salt = crypto.randomBytes(16);
    const order: PresaleOrder = {
      id: `pre_${uuidv4().replace(/-/g, "")}`,
      orderNumber: uniqueOrderNumber(),
      productId: "formula-presale",
      productName: "专属配方预售",
      amountCents: 500,
      status: "PENDING_REVIEW",
      contact,
      contactType: type,
      passwordSalt: salt.toString("base64url"),
      passwordHash: hashPassword(password, salt),
      recommendationId: recommendationId || cert?.certificateId || "",
      certificateId: certificateSnapshot?.certificateId,
      certificateSnapshot,
      originalFormulaSnapshot,
      formulaSnapshot,
      deliveryCopy: deliveryCopy(formulaSnapshot),
      createdAt,
      updatedAt: createdAt,
      expiresAt: new Date(Date.now() + EXPIRY_MS).toISOString(),
    };
    orders.set(order.id, order);
    saveOrders();
    issueLookupCookie(req, res, order);
    return res.status(201).json({ order: publicView(order) });
  });

  app.post("/api/presale/orders/lookup", (req: Request, res: Response) => {
    const identifier = clean(req.body?.identifier, 160);
    const password = req.body?.password;
    const normalized = normalizeContact(identifier);
    if (!identifier || !validPassword(password) || !lookupAllowed(req, normalized)) return res.status(429).json({ error: "订单信息或密码不正确，请稍后再试" });
    const candidates = Array.from(orders.values()).filter((order) => order.orderNumber === identifier || order.contact === normalized);
    const order = candidates.find((item) => passwordMatches(item, password));
    if (!order) {
      lookupFailure(req, normalized);
      return res.status(401).json({ error: "订单信息或密码不正确" });
    }
    clearLookupFailures(req, normalized);
    issueLookupCookie(req, res, order);
    return res.json({ order: publicView(order) });
  });

  app.get("/api/presale/orders/session", (req, res) => {
    const order = sessionOrder(req);
    if (!order) return res.status(401).json({ error: "订单查询会话已失效，请重新输入凭据" });
    return res.json({ order: publicView(order) });
  });

  app.get("/api/presale/orders/:id", (req, res) => {
    const order = sessionOrder(req);
    if (!order || (order.id !== req.params.id && order.orderNumber !== req.params.id)) return res.status(401).json({ error: "订单查询会话已失效，请重新输入凭据" });
    return res.json({ order: publicView(order) });
  });

  app.get("/api/admin/presale-overview", requireAdmin, (_req, res) => {
    const all = listPresaleOrders();
    const grouped = {
      pending: all.filter((order) => statusFor(order) === "PENDING_REVIEW").map(adminView),
      expired: all.filter((order) => statusFor(order) === "EXPIRED").map(adminView),
      released: all.filter((order) => statusFor(order) === "RELEASED").map(adminView),
      cancelled: all.filter((order) => statusFor(order) === "CANCELLED").map(adminView),
    };
    return res.json({
      mode: "formula-presale",
      note: "场外人工收款。管理员确认到账后，在这里核款并放行配方。",
      stats: { total: all.length, pending: grouped.pending.length, expired: grouped.expired.length, released: grouped.released.length, cancelled: grouped.cancelled.length },
      orders: all.slice(0, 100).map(adminView),
      groups: grouped,
    });
  });

  app.post("/api/admin/presale-orders/:id/release", requireAdmin, (req, res) => {
    const order = orders.get(req.params.id) || Array.from(orders.values()).find((item) => item.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "订单不存在" });
    const status = statusFor(order);
    if (status === "CANCELLED") return res.status(409).json({ error: "已取消订单不能放行" });
    if (status === "RELEASED") return res.json({ order: adminView(order) });
    updateOrder(order, { status: "RELEASED", releasedAt: order.releasedAt || now(), releasedBy: clean(req.body?.operator, 80) || "管理员" });
    return res.json({ order: adminView(order) });
  });

  app.post("/api/admin/presale-orders/:id/reset-password", requireAdmin, (req, res) => {
    const order = orders.get(req.params.id) || Array.from(orders.values()).find((item) => item.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "订单不存在" });
    const nextPassword = validPassword(req.body?.password) ? req.body.password : randomCode(10);
    const salt = crypto.randomBytes(16);
    updateOrder(order, { passwordSalt: salt.toString("base64url"), passwordHash: hashPassword(nextPassword, salt) });
    return res.json({ order: adminView(order), temporaryPassword: nextPassword });
  });

  app.post("/api/admin/presale-orders/:id/cancel", requireAdmin, (req, res) => {
    const order = orders.get(req.params.id) || Array.from(orders.values()).find((item) => item.orderNumber === req.params.id);
    if (!order) return res.status(404).json({ error: "订单不存在" });
    if (order.status === "RELEASED") return res.status(409).json({ error: "已放行订单不能取消" });
    updateOrder(order, { status: "CANCELLED", cancelledAt: now(), cancelReason: clean(req.body?.reason, 200) || "管理员关闭订单" });
    return res.json({ order: adminView(order) });
  });
}

function updateOrder(order: PresaleOrder, updates: Partial<PresaleOrder>) {
  Object.assign(order, updates, { updatedAt: now() });
  orders.set(order.id, order);
  saveOrders();
  return order;
}
