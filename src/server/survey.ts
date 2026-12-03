/**
 * 问卷回答。
 *
 * 一份回答 = 一次完整提交 + 一个用于去重的指纹。
 *
 * 去重约定（客户要求：同 IP 同设备只能回答一次）
 * ----------------------------------------------
 * 指纹 = sha256(IP + 设备标识)。两者都必须相同才算重复。
 *   - IP 变了（换网络）→ 允许再答
 *   - 设备变了（换手机）→ 允许再答
 * 这样既挡住「同一个人反复提交」，又不会误伤「同一办公室不同人」。
 *
 * 设备标识由前端生成并存在 localStorage，随提交一起带上。
 * 它不可信（能被清掉），但配合 IP 已经足够 —— 这不是安全边界，
 * 是防刷。真要严格，需要登录，而问卷是匿名的。
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SURVEY_FILE = process.env.SURVEY_FILE?.trim()
  || path.join(__dirname, "..", "data", "survey-responses.json");

export interface SurveyResponse {
  id: string;
  /** 去重指纹，sha256(ip + device)。 */
  fingerprint: string;
  /** 提交时由 Express 可信代理链解析出的客户端 IP。 */
  ip: string;
  /** 前端生成的设备标识。 */
  device: string;
  /** 浏览器 UA，人工核对用。 */
  userAgent: string;
  /** 提交时间。 */
  submittedAt: string;
  /**
   * 答案本体。结构由问卷决定，这里不强制形状 ——
   * 题目会改，存原始答案比存拆开的字段更耐用。
   */
  answers: Record<string, unknown>;
}

let responses: SurveyResponse[] = [];
let fingerprints = new Set<string>();
let loadFailed = false;

function clean(v: unknown, max = 300): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function now(): string {
  return new Date().toISOString();
}
function uid(): string {
  return `sv_${crypto.randomBytes(10).toString("hex")}`;
}

/** 算指纹。IP 与设备任一不同即视为不同的人。 */
export function fingerprintOf(ip: string, device: string): string {
  return crypto.createHash("sha256")
    .update(`${ip}|${device}`).digest("hex").slice(0, 40);
}

function load(): void {
  try {
    if (!fs.existsSync(SURVEY_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(SURVEY_FILE, "utf-8"));
    const list = Array.isArray(raw) ? raw : raw?.responses;
    if (!Array.isArray(list) || list.some((r: any) => !r || typeof r.id !== 'string'
      || typeof r.fingerprint !== 'string' || typeof r.submittedAt !== 'string')) {
      throw new Error('INVALID_SURVEY_STORE');
    }
    responses = list;
    fingerprints = new Set(responses.map((r) => r.fingerprint));
  } catch (err) {
    loadFailed = true;
    console.error("[survey] 读取失败，拒绝覆盖原文件:", (err as Error).message);
  }
}

function save(): boolean {
  try {
    const dir = path.dirname(SURVEY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // 先写临时文件再改名 —— 避免写一半断电留下坏 JSON
    const tmp = `${SURVEY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ responses }, null, 1), "utf-8");
    fs.renameSync(tmp, SURVEY_FILE);
    return true;
  } catch (err) {
    console.error("[survey] 保存失败:", (err as Error).message);
    return false;
  }
}

/** 这个 IP + 设备是否已经答过。 */
export function hasAnswered(ip: string, device: string): SurveyResponse | undefined {
  const fp = fingerprintOf(ip, device);
  return responses.find((r) => r.fingerprint === fp);
}

export interface SubmitInput {
  ip: string;
  device: string;
  userAgent: string;
  answers: Record<string, unknown>;
}

export interface SubmitResult {
  ok: boolean;
  error?: "PERSISTENCE_UNAVAILABLE";
  /** 重复提交时返回已有记录。 */
  duplicate?: SurveyResponse;
  created?: SurveyResponse;
}

export function submitResponse(input: SubmitInput): SubmitResult {
  if (loadFailed) return { ok: false, error: 'PERSISTENCE_UNAVAILABLE' };
  const device = clean(input.device, 80);
  const ip = clean(input.ip, 80) || "unknown";
  // 没有设备标识时退回用 UA 指纹 —— 至少能挡一部分重复
  const deviceKey = device || `ua:${crypto.createHash("sha256")
    .update(input.userAgent || "").digest("hex").slice(0, 24)}`;

  const existing = hasAnswered(ip, deviceKey);
  if (existing) return { ok: false, duplicate: existing };

  const record: SurveyResponse = {
    id: uid(),
    fingerprint: fingerprintOf(ip, deviceKey),
    ip,
    device: deviceKey,
    userAgent: clean(input.userAgent, 300),
    submittedAt: now(),
    answers: input.answers ?? {},
  };
  responses.push(record);
  fingerprints.add(record.fingerprint);
  if (!save()) {
    responses.pop();
    fingerprints.delete(record.fingerprint);
    return { ok: false, error: "PERSISTENCE_UNAVAILABLE" };
  }
  return { ok: true, created: record };
}

/** 全部回答，新的在前。 */
export function listResponses(): SurveyResponse[] {
  return responses.slice().sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

export function responseCount(): number {
  return responses.length;
}

/** 管理端用的脱敏视图 —— 不让客服看到完整 IP。 */
export function adminView(r: SurveyResponse) {
  return {
    id: r.id,
    submittedAt: r.submittedAt,
    // 只留前两段，便于判断地区又不完整暴露
    ipMasked: r.ip.includes(".")
      ? `${r.ip.split(".").slice(0, 2).join(".")}.*.*`
      : r.ip.slice(0, 8),
    answers: r.answers,
  };
}

load();
