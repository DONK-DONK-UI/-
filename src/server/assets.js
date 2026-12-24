/**
 * 配方资产。
 *
 * 一份资产 = 一个凭证 + 一个唯一名字 + 一段感觉简介 + 归属人。
 *
 * 关键约定
 * --------
 * - 名字全局唯一（大小写不敏感）。同一款气味再次生成时自动加序号，
 *   既保证唯一性，又保留「同款可追溯」。
 * - 简介由感觉画像生成，不可编辑；只有封面图可以由持有者更换。
 * - 配方内容（原料与比例）从不进入这里 —— 它留在 certificate-store 的 sealed 段。
 */
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";
import { normalizeInterpretation } from "./interpretation.js";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSET_FILE = process.env.ASSET_FILE?.trim()
    || path.join(__dirname, "..", "data", "formula-assets.json");
/** 预设封面（客户端可自选，也可自己上传）。 */
export const PRESET_COVERS = [
    "/assets/covers/cover-01.svg",
    "/assets/covers/cover-02.svg",
    "/assets/covers/cover-03.svg",
    "/assets/covers/cover-04.svg",
    "/assets/covers/cover-05.svg",
    "/assets/covers/cover-06.svg",
];
import { PersistentMap, transaction } from './storage.js';
const assets = new PersistentMap('assets', ASSET_FILE, normalize);
/** 已用名字的归一化集合，用于 O(1) 查重。 */
const nameIndex = { has: (key) => Array.from(assets.values()).some(a => a.nameKey === key),
    get size() { return assets.size; } };
// ---------------------------------------------------------------------------
function clean(v, max = 200) {
    return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function now() {
    return new Date().toISOString();
}
function nameKeyOf(name) {
    return name.replace(/\s+/g, "").toLowerCase();
}
function normalize(value) {
    if (!value || typeof value !== "object")
        return null;
    const raw = value;
    const id = clean(raw.id, 64);
    const name = clean(raw.name, 80);
    if (!id || !name)
        return null;
    return {
        id,
        name,
        nameKey: clean(raw.nameKey, 80) || nameKeyOf(name),
        cardTone: clean(raw.cardTone, 16) || undefined,
        tagline: clean(raw.tagline, 200),
        description: clean(raw.description, 800),
        certificateId: clean(raw.certificateId, 80),
        fingerprint: clean(raw.fingerprint, 80),
        cover: clean(raw.cover, 200) || PRESET_COVERS[0],
        ownerId: clean(raw.ownerId, 80),
        creatorId: clean(raw.creatorId, 80) || undefined,
        feelingProfile: Array.isArray(raw.feelingProfile)
            ? raw.feelingProfile
            : [],
        interpretation: normalizeInterpretation(raw.interpretation),
        sourceText: clean(raw.sourceText, 1200) || undefined,
        listingId: clean(raw.listingId, 80) || null,
        note: clean(raw.note, 200) || undefined,
        createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now(),
        updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now(),
    };
}
// ---------------------------------------------------------------------------
// 唯一命名
// ---------------------------------------------------------------------------
const ROMAN = ["", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
/**
 * 在候选名里挑一个尚未被使用的；都被占用则加序号。
 * 序号上限后追加短哈希，保证一定能落到唯一值。
 */
export function claimName(candidates) {
    for (const raw of candidates) {
        const name = clean(raw, 60);
        if (!name)
            continue;
        const key = nameKeyOf(name);
        if (!nameIndex.has(key)) {
            return { name, nameKey: key };
        }
    }
    const base = clean(candidates.find((c) => clean(c, 60)) ?? "无名配方", 48);
    for (let i = 1; i < ROMAN.length; i += 1) {
        const candidate = `${base} · ${ROMAN[i]}`;
        const key = nameKeyOf(candidate);
        if (!nameIndex.has(key))
            return { name: candidate, nameKey: key };
    }
    const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
    const name = `${base} · ${suffix}`;
    return { name, nameKey: nameKeyOf(name) };
}
export function isNameTaken(name) {
    return nameIndex.has(nameKeyOf(name));
}
export function createAsset(input) {
    return transaction(() => {
        const { name, nameKey } = claimName(input.nameCandidates);
        const ts = now();
        const asset = {
            id: `fa_${crypto.randomUUID().replace(/-/g, "")}`,
            name,
            nameKey,
            cardTone: input.cardTone,
            tagline: clean(input.tagline, 200),
            description: clean(input.description, 800),
            certificateId: input.certificateId,
            fingerprint: input.fingerprint,
            cover: input.cover && PRESET_COVERS.includes(input.cover)
                ? input.cover
                : PRESET_COVERS[assets.size % PRESET_COVERS.length],
            ownerId: input.ownerId,
            creatorId: input.ownerId,
            feelingProfile: input.feelingProfile ?? [],
            interpretation: input.interpretation,
            sourceText: clean(input.sourceText, 1200) || undefined,
            listingId: null,
            createdAt: ts,
            updatedAt: ts,
        };
        assets.set(asset.id, asset);
        return asset;
    });
}
export function getAsset(id) {
    return assets.get(id);
}
export function assetsByOwner(ownerId) {
    return Array.from(assets.values())
        .filter((a) => a.ownerId === ownerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export function assetByCertificate(certificateId) {
    return Array.from(assets.values()).find((a) => a.certificateId === certificateId);
}
export function updateAsset(id, patch) {
    return transaction(() => {
        const asset = assets.get(id);
        if (!asset)
            return undefined;
        Object.assign(asset, patch, { updatedAt: now() });
        assets.set(id, asset);
        return asset;
    });
}
/** 转移所有权（交易成交时调用）。 */
export function transferAsset(id, toOwnerId) {
    return transaction(() => {
        const asset = assets.get(id);
        if (!asset)
            return undefined;
        revokeShowcase(id);
        asset.ownerId = toOwnerId;
        asset.listingId = null;
        asset.updatedAt = now();
        assets.set(id, asset);
        return asset;
    });
}
export function listAssets() {
    return Array.from(assets.values());
}
export function assetCount() {
    return assets.size;
}
export function usedNameCount() {
    return nameIndex.size;
}
// Keep bearer links outside the asset so other views cannot expose them.
const links = new PersistentMap('asset-showcase-links');
const targets = new PersistentMap('asset-showcase-targets');
function revokeShowcase(id) {
    const token = links.get(id);
    if (token)
        targets.delete(token);
    links.delete(id);
}
export function showcasePath(id) {
    const token = links.get(id);
    return token ? '/app/show/' + token : null;
}
export function setShowcase(id, userId, enabled) {
    return transaction(() => {
        const asset = getAsset(id);
        if (!userId || !asset || asset.ownerId !== userId)
            return undefined;
        if (!enabled)
            revokeShowcase(id);
        else if (!links.has(id)) {
            const token = crypto.randomBytes(24).toString('hex');
            links.set(id, token);
            targets.set(token, id);
        }
        return { path: showcasePath(id) };
    });
}
export function readShowcase(token) {
    if (!/^[a-f0-9]{48}$/.test(token))
        return;
    const id = targets.get(token);
    if (!id)
        return;
    const a = getAsset(id);
    if (!a || links.get(id) !== token)
        return;
    return { name: a.name, tagline: a.tagline, description: a.description, cardTone: a.cardTone };
}
