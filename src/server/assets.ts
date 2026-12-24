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
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import type { Interpretation } from "./interpretation.js";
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

export interface FormulaAsset {
  id: string;
  /** 唯一名字，全局不重复。 */
  name: string;
  /** 名字的归一化形式，用于查重。 */
  nameKey: string;
  /** 感觉简介，由画像生成，不可编辑。 */
  cardTone?: string;
  tagline: string;
  /** 更长的一段描述，展示在详情页。 */
  description: string;
  /** 关联的凭证编号 —— 资产的身份来源。 */
  certificateId: string;
  /** 配方指纹，用于证明唯一性。 */
  fingerprint: string;
  /** 封面：预设路径或上传后的路径。 */
  cover: string;
  /** 持有者。 */
  ownerId: string;
  /** 原始创作者，不随资产转让变更；缺失表示历史记录来源未核实。 */
  creatorId?: string;
  /** 感觉画像快照，详情页展示用。 */
  feelingProfile: Array<{ label: string; high: string[]; low: string[]; intensity: number }>;
  /**
   * 「为什么是这个气味」三件套 —— 下单时冻结，交付时原样搬过来。
   * 有它，重新打开作品才能看到和付款当时一模一样的解释。
   */
  interpretation?: Interpretation;
  /** 用户下单时写的内容，作品页的「创作素材」直接展示这一份。 */
  sourceText?: string;
  /** 当前挂单 id（若在售）。 */
  listingId: string | null;
  /** 上架时卖家写的备注。 */
  note?: string;
  createdAt: string;
  updatedAt: string;
}

import { PersistentMap, transaction } from './storage.js';
const assets = new PersistentMap<FormulaAsset>('assets', ASSET_FILE, normalize);
/** 已用名字的归一化集合，用于 O(1) 查重。 */
const nameIndex = { has: (key: string) => Array.from(assets.values()).some(a => a.nameKey === key),
  get size() { return assets.size; } };

// ---------------------------------------------------------------------------
function clean(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function now(): string {
  return new Date().toISOString();
}
function nameKeyOf(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

function normalize(value: unknown): FormulaAsset | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = clean(raw.id, 64);
  const name = clean(raw.name, 80);
  if (!id || !name) return null;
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
      ? (raw.feelingProfile as FormulaAsset["feelingProfile"])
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
export function claimName(candidates: string[]): { name: string; nameKey: string } {
  for (const raw of candidates) {
    const name = clean(raw, 60);
    if (!name) continue;
    const key = nameKeyOf(name);
    if (!nameIndex.has(key)) {
      return { name, nameKey: key };
    }
  }
  const base = clean(candidates.find((c) => clean(c, 60)) ?? "无名配方", 48);
  for (let i = 1; i < ROMAN.length; i += 1) {
    const candidate = `${base} · ${ROMAN[i]}`;
    const key = nameKeyOf(candidate);
    if (!nameIndex.has(key)) return { name: candidate, nameKey: key };
  }
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  const name = `${base} · ${suffix}`;
  return { name, nameKey: nameKeyOf(name) };
}

export function isNameTaken(name: string): boolean {
  return nameIndex.has(nameKeyOf(name));
}

// ---------------------------------------------------------------------------
// 读写
// ---------------------------------------------------------------------------
export interface CreateAssetInput {
  ownerId: string;
  certificateId: string;
  fingerprint: string;
  nameCandidates: string[];
  cardTone?: string;
  tagline: string;
  description: string;
  feelingProfile: FormulaAsset["feelingProfile"];
  /** 「为什么是这个气味」三件套，随订单一起带过来。 */
  interpretation?: FormulaAsset["interpretation"];
  /** 用户原始输入，作品页展示。 */
  sourceText?: string;
  cover?: string;
}

export function createAsset(input: CreateAssetInput): FormulaAsset {
  return transaction(() => {
  const { name, nameKey } = claimName(input.nameCandidates);
  const ts = now();
  const asset: FormulaAsset = {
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

export function getAsset(id: string): FormulaAsset | undefined {
  return assets.get(id);
}

export function assetsByOwner(ownerId: string): FormulaAsset[] {
  return Array.from(assets.values())
    .filter((a) => a.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function assetByCertificate(certificateId: string): FormulaAsset | undefined {
  return Array.from(assets.values()).find((a) => a.certificateId === certificateId);
}

export function updateAsset(id: string, patch: Partial<FormulaAsset>): FormulaAsset | undefined {
  return transaction(() => {
  const asset = assets.get(id);
  if (!asset) return undefined;
  Object.assign(asset, patch, { updatedAt: now() });
  assets.set(id, asset);
  return asset;
  });
}

/** 转移所有权（交易成交时调用）。 */
export function transferAsset(id: string, toOwnerId: string): FormulaAsset | undefined {
  return transaction(() => {
  const asset = assets.get(id);
  if (!asset) return undefined;
  revokeShowcase(id);
  asset.ownerId = toOwnerId;
  asset.listingId = null;
  asset.updatedAt = now();
  assets.set(id, asset);
  return asset;
  });
}

export function listAssets(): FormulaAsset[] {
  return Array.from(assets.values());
}

export function assetCount(): number {
  return assets.size;
}

export function usedNameCount(): number {
  return nameIndex.size;
}

// Keep bearer links outside the asset so other views cannot expose them.
const links = new PersistentMap<string>('asset-showcase-links');
const targets = new PersistentMap<string>('asset-showcase-targets');
function revokeShowcase(id:string) {
  const token = links.get(id);
  if (token) targets.delete(token);
  links.delete(id);
}
export function showcasePath(id:string) {
  const token = links.get(id);
  return token ? '/app/show/'+token : null;
}
export function setShowcase(id:string, userId:string, enabled:boolean) {
  return transaction(()=>{
    const asset = getAsset(id);
    if (!userId || !asset || asset.ownerId !== userId) return undefined;
    if (!enabled) revokeShowcase(id);
    else if (!links.has(id)) {
      const token = crypto.randomBytes(24).toString('hex');
      links.set(id, token);
      targets.set(token, id);
    }
    return {path:showcasePath(id)};
  });
}
export function readShowcase(token:string) {
  if (!/^[a-f0-9]{48}$/.test(token)) return;
  const id = targets.get(token);
  if (!id) return;
  const a = getAsset(id);
  if (!a || links.get(id) !== token) return;
  return {name:a.name, tagline:a.tagline, description:a.description, cardTone:a.cardTone};
}
