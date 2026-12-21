/** 旧匿名问卷只读保留；新提交按已登录用户的内部 ID 存入 SQLite。 */
import { PersistentMap, transaction } from './storage.js';
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SURVEY_FILE = process.env.SURVEY_FILE?.trim()
    || path.join(__dirname, "..", "data", "survey-responses.json");
let responses = [];
const accountResponses = new PersistentMap('account-surveys');
let loadFailed = false;
function clean(v, max = 300) {
    return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function now() {
    return new Date().toISOString();
}
function uid() {
    return `sv_${crypto.randomBytes(10).toString("hex")}`;
}
function load() {
    try {
        if (!fs.existsSync(SURVEY_FILE))
            return;
        const raw = JSON.parse(fs.readFileSync(SURVEY_FILE, "utf-8"));
        const list = Array.isArray(raw) ? raw : raw?.responses;
        if (!Array.isArray(list) || list.some((r) => !r || typeof r.id !== 'string'
            || typeof r.fingerprint !== 'string' || typeof r.submittedAt !== 'string')) {
            throw new Error('INVALID_SURVEY_STORE');
        }
        responses = list;
    }
    catch (err) {
        loadFailed = true;
        console.error("[survey] 读取失败，拒绝覆盖原文件:", err.message);
    }
}
export function hasAnswered(userId) {
    return accountResponses.get(userId);
}
export function submitResponse(input) {
    if (!input.userId || loadFailed)
        return { ok: false, error: 'PERSISTENCE_UNAVAILABLE' };
    try {
        return transaction(() => {
            const duplicate = hasAnswered(input.userId);
            if (duplicate)
                return { ok: false, duplicate };
            const created = {
                id: uid(), submittedAt: now(), ip: clean(input.ip, 80), answers: input.answers,
            };
            accountResponses.set(input.userId, created);
            return { ok: true, created };
        });
    }
    catch {
        return { ok: false, error: 'PERSISTENCE_UNAVAILABLE' };
    }
}
/** 全部回答，新的在前。 */
export function listResponses() {
    return [...responses, ...accountResponses.values()].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}
export function responseCount() {
    return responses.length + accountResponses.size;
}
/** 管理端用的脱敏视图 —— 不让客服看到完整 IP。 */
export function adminView(r) {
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
