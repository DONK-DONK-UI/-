import express from 'express';
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FORMULA_PRICE_CENTS, CREATION_PRICE_CENTS, PERFUME_SPECS, TOPUP_TIERS, createOrder, getOrder, orderStats, orderView, ordersByUser, updateOrder, listOrders, reviewOrder, } from "./orders.js";
import { PRESET_COVERS, assetByCertificate, assetsByOwner, getAsset, listAssets, readShowcase, setShowcase, showcasePath, updateAsset, } from "./assets.js";
import { attachUser, publicUser, requireUser } from "./auth.js";
import { chooseTone } from "./card-tone.js";
import { creators, isCreator } from "./team.js";
import { listUsers, getByUid, findById } from "./users.js";
import { publicRecord, sealedRecord } from "./certificate-store.js";
import { issueCodes, listCodes, redeemCode, revokeCode } from "./creation-codes.js";
import { consumeRate, PersistentMap } from "./storage.js";
const scentWishes = new PersistentMap("scent_wishes", "", (v) => (v && typeof v === "object" && typeof v.id === "string" ? v : null));
import { publicCertificateReviews } from './certificate-reviews.js';
import { runPipeline } from "./pipeline-bridge.js";
import { fulfilOrder, purchaseListedAsset } from "./fulfil.js";
import { parseUserFeeling, safePublicEvidence } from "./creation/contract.js";
import { ModelLimitError, previewLimit, physicalDeliveryAllowed } from "./creation/admission.js";
import { submitCreation, getCreationJob, creationJobAccess, getPrivateInput, deletePrivateInput, getOriginal, storeOriginal } from './creation/jobs.js';
import { clientIp } from "./client-ip.js";
import { adminView as surveyAdminView, hasAnswered, listResponses, responseCount, submitResponse, } from "./survey.js";
import https from "https";
import { locate, locateByIp } from "./locate.js";
/** 客服二维码（沿用现有企业微信海报）。 */
const SERVICE_QR = "/brand/enterprise-wechat-poster.jpg";
/**
 * 附件：数量与格式在服务端也校验一遍（前端拦截只是体验，不是安全边界）。
 *
 * 名额（客户指定）：图片最多 9 张；图片之外的附件最多 5 个，**不限格式**。
 * 两类分开算，传满 9 张图之后仍能再传 5 个文档。
 */
const MAX_IMAGES = 9;
const MAX_OTHERS = 5;
const MAX_ATTACHMENTS = MAX_IMAGES + MAX_OTHERS;
/** 图片扩展名。 */
const IMAGE_EXT = [
    "jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "bmp", "avif", "tiff", "tif",
];
/* 单文件上限 50MB（客户指定）。
   注意：前端会先把图片压到长边 1600px 再发（base64 会膨胀 33%，
   50MB 原图变成 67MB 请求体，模型也收不了）。
   这里按 50MB 放宽是给「原图可以选」这个体验兜底，正常请求远小于此。 */
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** 9 张压缩图片经 JSON 上传。必须拒绝无内容图片，不能只分析第一张。 */
const MAX_IMAGE_BASE64_CHARS = 8 * 1024 * 1024;
const MAX_ALL_IMAGE_BASE64_CHARS = 45 * 1024 * 1024;
function extOf(name) {
    const i = name.lastIndexOf(".");
    return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}
/**
 * 链路跑失败时，给用户一句能照着做的话。
 *
 * 为什么需要
 * ----------
 * 输入太短或太泛（比如只发一个「x」、或者只挂了一个我们读不出内容的文件）
 * 时，模型 24 个维度全判 UNKNOWN，架构那一步没有可用目标，链路直接以
 * `stage: "architect"` 失败。原来这里原样把内部结构吐给前端，
 * 界面只能显示「下单失败，请重试」—— 用户重试一百次也一样，
 * 因为他需要改的是输入，不是重试。
 *
 * 判据：feeling 里 24 个维度**一个都不是 KNOWN**，就是「什么都没读出来」。
 */
function unreadableInput(out) {
    const feeling = out.feeling;
    if (!feeling || typeof feeling !== "object")
        return false;
    const values = Object.values(feeling);
    if (!values.length)
        return false;
    return values.every((v) => String(v).toUpperCase() === "UNKNOWN");
}
const UNREADABLE_HINT = "这次的内容没能读出可用的信息。可以多写一两句具体的（谁、在哪、什么天气、当时什么感觉），"
    + "或者传一张图片；Word / Excel 和纯文本我们会读里面的文字，"
    + "PDF、压缩包这类只记文件名，读不到内容 —— 把要点贴在输入框里最稳。";
/**
 * 校验并整理请求体。
 *
 * V16：全部可解读图片同时交给同一次模型解译，非图片仅使用客户端
 * 已提取的真实文本正文；附件名仅用于来源关联，不冒充内容。
 */
function prepareInput(body) {
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length > 26000)
        return { ok: false, status: 413, error: 'TEXT_TOO_LONG', text: '', attachmentNames: [] };
    const documents = [];
    const attached = Array.isArray(body?.attachments) ? body.attachments : [];
    let feelingExplicit = {};
    let feelingOverrides = {};
    try {
        feelingExplicit = parseUserFeeling(body?.feelingExplicit, "USER_EXPLICIT");
        feelingOverrides = parseUserFeeling(body?.feelingOverrides, "USER_OVERRIDE");
    }
    catch (error) {
        return { ok: false, status: 400, error: error instanceof Error ? error.message : "INVALID_FEELING", text, attachmentNames: [] };
    }
    if (attached.length > MAX_ATTACHMENTS) {
        return {
            ok: false, status: 400,
            error: `附件最多 ${MAX_IMAGES} 张图片加 ${MAX_OTHERS} 个文件`,
            text, attachmentNames: [],
        };
    }
    const names = [];
    const extras = [];
    let image;
    const images = [];
    const inputSources = [];
    if (text)
        inputSources.push({ sourceId: "TEXT_01", kind: "TEXT" });
    let imageChars = 0;
    let imageCount = 0;
    let otherCount = 0;
    for (const raw of attached) {
        if (!raw || typeof raw !== "object")
            continue;
        const a = raw;
        const name = typeof a.name === "string" ? a.name.trim().slice(0, 200) : "";
        if (!name)
            continue;
        const declaredSize = Number(a.size ?? 0);
        if (!Number.isFinite(declaredSize) || declaredSize < 0 || declaredSize > MAX_FILE_BYTES) {
            return { ok: false, status: 413, error: `附件「${name}」超过大小限制`, text, attachmentNames: [] };
        }
        const ext = extOf(name);
        const isImage = IMAGE_EXT.includes(ext);
        /*
          格式不设白名单 —— 客户要求「5 个其他任意附件」。
          非图片的附件我们只把**文件名**拼进描述，不会执行、不会解析内容，
          所以放开格式没有额外风险（文本类才读正文，见下面）。
        */
        if (isImage) {
            imageCount += 1;
            if (imageCount > MAX_IMAGES) {
                return {
                    ok: false, status: 400,
                    error: `图片最多 ${MAX_IMAGES} 张`, text, attachmentNames: [],
                };
            }
        }
        else {
            otherCount += 1;
            if (otherCount > MAX_OTHERS) {
                return {
                    ok: false, status: 400,
                    error: `图片之外最多 ${MAX_OTHERS} 个附件`, text, attachmentNames: [],
                };
            }
        }
        names.push(name);
        const b64 = typeof a.base64 === "string" ? a.base64.trim() : "";
        if (isImage) {
            // V14 会随 attachments 提交每张压缩图；未提交内容就不能假装分析了图片。
            if (!b64 || b64.length > MAX_IMAGE_BASE64_CHARS || !/^(data:image\/[a-z0-9.+-]+;base64,)?[A-Za-z0-9+/=\s]+$/i.test(b64)) {
                return { ok: false, status: 400, error: `图片「${name}」缺少可解读内容或格式不正确`, text, attachmentNames: [] };
            }
            imageChars += b64.length;
            if (imageChars > MAX_ALL_IMAGE_BASE64_CHARS) {
                return { ok: false, status: 413, error: "图片总大小超过处理上限，请压缩后重试", text, attachmentNames: [] };
            }
            const sourceId = `PHOTO_${String(imageCount).padStart(2, "0")}`;
            images.push({ sourceId, image_base64: b64 });
            inputSources.push({ sourceId, kind: "PHOTO", name });
            if (!image)
                image = b64;
        }
        else {
            inputSources.push({ sourceId: `DOC_${String(otherCount).padStart(2, "0")}`, kind: "DOCUMENT", name });
        }
        const content = typeof a.text === "string" ? a.text.trim() : "";
        // 文本类：限长，避免大文件把 prompt 撑爆
        if (content && !isImage) {
            documents.push({ sourceId: `DOC_${String(otherCount).padStart(2, '0')}`, text: content.slice(0, 4000) });
            extras.push(content.slice(0, 4000));
        }
    }
    // 文件名只能作为元数据，不能作为感觉证据；仅已提取正文的文件参与理解。
    let combined = text;
    // 兼容旧版单图直传，但 V14 的 attachments 才是多图权威来源。
    if (!images.length && typeof body?.image_base64 === "string" && body.image_base64.trim()) {
        const legacyImage = body.image_base64.trim();
        if (legacyImage.length > MAX_IMAGE_BASE64_CHARS) {
            return { ok: false, status: 413, error: "图片过大，请压缩后重试", text, attachmentNames: [] };
        }
        images.push({ sourceId: "PHOTO_01", image_base64: legacyImage });
        inputSources.push({ sourceId: "PHOTO_01", kind: "PHOTO", name: "image" });
        image = legacyImage;
    }
    if (!text && !images.length && !extras.length) {
        return { ok: false, status: 422, error: "附件尚未提取到可读内容，请把关键文字贴进创作框，或上传可解读的照片", text, attachmentNames: names };
    }
    if (!combined.trim() && !images.length && !documents.length) {
        return { ok: false, status: 400, error: "写一句，或者传个附件", text, attachmentNames: names };
    }
    return { ok: true, status: 200, text: combined, image, images, documents, inputSources,
        feelingExplicit, feelingOverrides, attachmentNames: names };
}
/**
 * 用城市名换取坐标，给「按 IP 定位」补天气用。
 * Open-Meteo 的免费地理编码，无需密钥。
 */
async function coordsOf(placeName) {
    /*
      中文地名 → 坐标，用 Open-Meteo 的地理编码。
  
      踩过的坑（实测，见 _bridge_proof/probe_geocode.mjs）：
        「北京市」→ 空结果      「杭州市」→ 空结果      「深圳市」→ 空结果
        「上海市」→ 美国伊利诺伊州的 Shanghai（41.05, -90.49）—— 比查不到更糟
      带「市」的写法它基本匹配不上，去掉「市」才行（「杭州」能查到）。
      而且必须按国家码过滤，否则会拿到同名的外国地点。
  
      所以：两种写法都试，只接受 country_code 为 CN 的结果。
    */
    const bare = placeName.replace(/^中国/, "").trim();
    const cityMatch = bare.match(/[^省市区县]{2,}(?=市)/)?.[0];
    const candidates = [...new Set([
            cityMatch, // 「北京市东城区」→「北京」
            bare.replace(/市$/, ""), // 「杭州市」→「杭州」
            bare,
        ].filter((x) => Boolean(x)))];
    for (const name of candidates) {
        const hit = await geocodeOne(name);
        if (hit)
            return hit;
    }
    return null;
}
/** 查一个地名，只认中国的结果。 */
async function geocodeOne(name) {
    return new Promise((resolve) => {
        const url = "https://geocoding-api.open-meteo.com/v1/search"
            + `?name=${encodeURIComponent(name)}&count=5&language=zh&format=json`;
        const req = https.get(url, {
            family: 4,
            timeout: 8000,
            headers: { "Accept-Language": "zh-CN,zh" },
        }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                resolve(null);
                return;
            }
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (c) => { body += c; });
            res.on("end", () => {
                try {
                    const d = JSON.parse(body);
                    const hit = (d.results ?? []).find((r) => r.country_code === "CN");
                    resolve(hit ? [hit.latitude, hit.longitude] : null);
                }
                catch {
                    resolve(null);
                }
            });
            res.on("error", () => resolve(null));
        });
        req.on("error", () => resolve(null));
        req.on("timeout", () => { req.destroy(); resolve(null); });
    });
}
/** 同一进程内的并发请求锁；成功订单另有落盘的幂等键，跨进程仍需数据库唯一索引。 */
const makeRequestsInFlight = new Set();
export function registerAppRoutes(app) {
    const physicalDeliveryGate = (_req, res, next) => {
        if (process.env.SUNSHINE_ENABLE_PHYSICAL_DELIVERY !== "true") {
            return res.status(503).json({ code: "PHYSICAL_DELIVERY_DISABLED", error: "实体交付尚未开放" });
        }
        next();
    };
    const requireCreationOwner = (id, userId, res) => {
        const access = creationJobAccess(id, userId);
        if (access === 'OWNER')
            return true;
        if (access === 'FORBIDDEN') {
            res.status(403).json({ code: 'FORBIDDEN', error: '无权访问该任务' });
        }
        else {
            res.status(404).json({ code: 'CREATION_NOT_FOUND', error: '任务不存在' });
        }
        return false;
    };
    // 所有需要识别用户的路由都要先解析 cookie。
    // 注意：/api/market 也必须在这里挂上 —— requireUser 依赖 res.locals.userId，
    // 漏挂会导致已登录用户在市场上架/购买时被判定为未登录。
    app.use("/api/app", attachUser);
    app.use("/api/me", attachUser);
    app.use("/api/market", attachUser);
    /**
     * 一键取位置与天气。
     *
     * 走服务端而不是浏览器直连第三方：服务器实测能连通（Open-Meteo ~1s、
     * BigDataCloud ~3.4s），而手机网络能否连上境外接口不确定。
     *
     * 参数二选一：
     *   ?lat=&lng=   —— 客户端定位结果，最准
     *   ?byIp=1      —— 用户拒绝定位权限时按 IP 兜底
     */
    app.get("/api/app/locate", async (req, res) => {
        const byIp = req.query.byIp === "1";
        const lat = Number(req.query.lat);
        const lng = Number(req.query.lng);
        const hasCoords = Number.isFinite(lat) && Number.isFinite(lng)
            && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
        if (byIp) {
            const ip = clientIp(req);
            const place = await locateByIp(ip);
            if (!place) {
                return res.json({
                    ok: false, place: null, weather: null,
                    notes: ["按网段也没定位到，直接写地名吧"],
                });
            }
            /*
              取天气要用坐标。IP 源本来就给了坐标，优先用它 ——
              再拿中文地名去反查一次既慢又不可靠（实测带「市」的名字查不到）。
              只有坐标缺失时才退回反查。
            */
            const coords = place.lat !== undefined && place.lng !== undefined
                ? [place.lat, place.lng]
                : await coordsOf(place.name);
            const weather = coords ? (await locate(coords[0], coords[1])).weather : null;
            return res.json({
                ok: true, place, weather,
                notes: weather ? [] : ["天气没取到，可以自己写一个"],
            });
        }
        if (!hasCoords) {
            return res.status(400).json({ error: "缺少坐标" });
        }
        const result = await locate(lat, lng);
        return res.json(result);
    });
    /** 客户端配置：价格、充值档位、预设封面、客服二维码。 */
    app.post("/api/admin/card-tone", requireAdminLocal, async (req, res) => {
        const name = String(req.body?.name ?? "").trim().slice(0, 60);
        if (!name || !req.is("application/json"))
            return res.status(400).json({ error: "请填写作品名" });
        if (!process.env.QWEN_API_KEY)
            return res.status(503).json({ error: "尚未配置千问" });
        const tone = await chooseTone(name, String(req.body.tagline ?? "").slice(0, 120), String(req.body.description ?? "").slice(0, 240));
        if (!tone)
            return res.status(502).json({ error: "千问暂不可用" });
        return res.json({ tone });
    });
    app.get("/api/admin/creation-codes", requireAdminLocal, (_req, res) => {
        res.set('Cache-Control', 'no-store').json({ codes: listCodes() });
    });
    app.post("/api/admin/creation-codes", requireAdminLocal, (req, res) => {
        res.set('Cache-Control', 'no-store');
        const { count, revoke } = req.body ?? {};
        if (typeof revoke === 'string')
            return revokeCode(revoke) ? res.json({ ok: true })
                : res.status(409).json({ error: '此码已使用或已作废' });
        if (!Number.isInteger(count) || count < 1 || count > 100)
            return res.status(400).json({ error: '每次可生成 1 至 100 个码' });
        return res.status(201).json({ issued: issueCodes(count) });
    });
    app.post("/api/app/orders/:id/redeem", requireUser, (req, res) => {
        const uid = res.locals.userId;
        if (!consumeRate('redeem:' + uid, 10, 60000) || !consumeRate('redeem-ip:' + clientIp(req), 80, 60000))
            return res.status(429).json({ error: '尝试过于频繁，请一分钟后再试' });
        try {
            const result = redeemCode(uid, req.params.id, req.body?.code);
            if ('error' in result)
                return res.status(409).json(result);
            return res.json({ order: orderView(result.order) });
        }
        catch {
            return res.status(503).json({ error: '暂时无法兑换，请刷新订单后重试' });
        }
    });
    app.get("/api/admin/team-creators", requireAdminLocal, (_req, res) => {
        res.set("Cache-Control", "no-store").json({ accounts: listUsers().map(({ username, uid }) => ({ username, uid })), members: Array.from(creators.entries()).map(([id, m]) => ({ ...m, username: findById(id)?.username ?? "已注销" })) });
    });
    app.post("/api/admin/team-creators", requireAdminLocal, (req, res) => {
        if (!req.is("application/json") || typeof req.body?.enabled !== "boolean")
            return res.status(400).json({ error: "请指定授权操作" });
        const uid = String(req.body.uid ?? "").trim().toUpperCase();
        const user = /^SP-[A-Z0-9]{6}$/.test(uid) ? getByUid(uid) : undefined;
        if (!user)
            return res.status(404).json({ error: "未找到该 UID" });
        if (req.body.enabled) {
            if (!creators.has(user.id))
                creators.set(user.id, { uid, since: new Date().toISOString() });
        }
        else
            creators.delete(user.id);
        return res.json({ uid, enabled: isCreator(user.id) });
    });
    app.get("/api/app/config", attachUser, (_req, res) => {
        res.set("Cache-Control", "private, no-store").json({
            teamCreation: isCreator(res.locals.userId),
            formulaPriceCents: CREATION_PRICE_CENTS,
            formulaPrice: (CREATION_PRICE_CENTS / 100).toFixed(2),
            topupTiers: TOPUP_TIERS,
            presetCovers: PRESET_COVERS,
            serviceQr: SERVICE_QR,
            currency: "CNY",
            paymentMode: "MANUAL_CONFIRM",
            physicalDeliveryAvailable: process.env.SUNSHINE_ENABLE_PHYSICAL_DELIVERY === "true",
        });
    });
    /**
     * 创作页底部那四个入口的正文（作品示例 / 价格与交付 / 资料说明 / 帮助）。
     *
     * 内容全部按本站真实规则写，不抄演示站的占位文案：
     *   - 价格读实际配置，调价后这里跟着变
     *   - 「生成失败会不会扣费」按真实时序回答 —— 链路在下单之前就跑完了，
     *     跑不通根本走不到付款，所以原文是「生成失败不产生订单、不扣费」
     *   - 客服入口就是站内那个企业微信二维码
     */
    app.get("/api/app/info", (_req, res) => {
        const price = (CREATION_PRICE_CENTS / 100).toFixed(2);
        res.json({
            price: {
                title: "价格与交付",
                paragraphs: [
                    `本次 ¥${price}，生成一份数字气味作品，包含作品名称、气味描述、创作感受、气味画像和作品记录。`,
                    "付款完成后立刻交付，作品自动保存到「我的」，随时可以重新打开。",
                    "目前为数字作品，不包含实体成品；实体制作仍在规划中。",
                ],
            },
            data: {
                title: "资料说明",
                paragraphs: [
                    "你写下的文字、上传的图片、以及可选的创作线索，都只作为这次创作的素材。",
                    "SUNSHINE 先从这些内容里解读感受，再把感受转化为气味表达，最后在可用原料里筛选并配比。",
                    "生日、星座、MBTI、幸运色这类线索只是创作素材，不代表对你个人特质的判断。",
                ],
            },
            help: {
                title: "帮助",
                paragraphs: [
                    "生成失败：不会产生订单，也不会扣费，直接重试即可。",
                    "付款后没有看到作品：在「我的」里查看，或下拉刷新作品列表；订单异常请带订单号联系客服。",
                    "重复付款、需要退款、或对作品有疑问：扫码联系客服，我们的工作时间内会回复。",
                ],
                qr: SERVICE_QR,
            },
        });
    });
    /**
     * 免费预览：文字/图片/附件 → 感觉画像。不生成配方，不产生订单。
     */
    /** 免费预览只调用感觉理解，不再启动原料库和 100% 配比求解器。 */
    app.post("/api/app/preview", requireUser, previewLimit, async (req, res) => {
        const input = prepareInput(req.body);
        if (!input.ok)
            return res.status(input.status).json({ error: input.error });
        const out = await runPipeline({
            op: "interpret",
            documents: input.documents ?? [],
            ...(input.text ? { text: input.text } : {}),
            ...(input.images?.length ? { images: input.images } : {}),
            feelingExplicit: input.feelingExplicit ?? {},
            feelingOverrides: input.feelingOverrides ?? {},
        });
        if (!out.ok) {
            const status = /CPA_|SPAWN|TIMEOUT/.test(String(out.error)) ? 502 : 500;
            return res.status(status).json({ ok: false, code: "UNDERSTANDING_UNAVAILABLE", error: "本次感觉解译没有完成，请稍后重试" });
        }
        const evidence = safePublicEvidence(out.dimensionEvidence, new Set((input.inputSources ?? []).map((source) => source.sourceId)));
        return res.json({
            ok: true, inputType: out.input_type, inputText: input.text,
            feelingProfile: out.feelingProfile ?? [], feeling24D: out.feeling ?? null,
            inferredFeeling24D: out.inferredFeeling24D ?? null,
            feelingOrigins: out.feelingOrigins ?? null,
            dimensionEvidence: evidence,
            evidenceStatus: out.evidenceStatus ?? "INSUFFICIENT",
            inputSources: input.inputSources ?? [],
            // 原料/结构只有正式引擎运行后才存在，避免免费预览虚构计算结果。
            materialCount: null, structureSummary: null,
            previewType: "FEELING_ONLY",
        });
    });
    /**
     * 下单制作。立即跑完整链路并冻结结果，但把名字与编号藏起来，
     * 直到客服确认为止。这样避免「付款后生成失败」的资损风险。
     */
    app.get("/api/app/creations/:id", requireUser, (req, res) => {
        const user = res.locals.user;
        if (!requireCreationOwner(req.params.id, user.id, res))
            return;
        const job = getCreationJob(req.params.id, user.id);
        if (!job)
            return res.status(404).json({ code: "CREATION_NOT_FOUND", error: "任务不存在" });
        const sourceManifest = getPrivateInput(job.id)?.sourceManifest ?? [];
        return res.json({ creation: job, sourceManifest });
    });
    app.get('/api/app/creations/:id/sources/:sourceId', requireUser, (req, res) => {
        const user = res.locals.user;
        if (!requireCreationOwner(req.params.id, user.id, res))
            return;
        const input = getPrivateInput(req.params.id);
        const image = (input?.images ?? []).find((i) => i.sourceId === req.params.sourceId);
        if (!image)
            return res.status(404).json({ code: 'SOURCE_NOT_FOUND' });
        const original = getOriginal(req.params.id, req.params.sourceId);
        const raw = String(original?.base64 ?? image.image_base64).replace(/^data:[^,]+,/, '');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Sunshine-Source-Variant', original ? 'ORIGINAL_UPLOADED' : 'SUBMITTED_IMAGE');
        res.setHeader('Content-Disposition', 'attachment; filename="source.bin"');
        return res.type('application/octet-stream').send(Buffer.from(raw, 'base64'));
    });
    app.put('/api/app/creations/:id/sources/:sourceId', requireUser, express.raw({ type: 'application/octet-stream', limit: '50mb' }), (req, res) => {
        const user = res.locals.user;
        if (!requireCreationOwner(req.params.id, user.id, res))
            return;
        if (!Buffer.isBuffer(req.body))
            return res.status(415).json({ code: 'OCTET_STREAM_REQUIRED' });
        const metadata = storeOriginal(req.params.id, user.id, req.params.sourceId, req.body);
        return res.status(201).json({ sourceId: req.params.sourceId, variant: 'ORIGINAL_UPLOADED', ...metadata });
    });
    app.delete('/api/app/creations/:id/inputs', requireUser, (req, res) => {
        const user = res.locals.user;
        if (!requireCreationOwner(req.params.id, user.id, res))
            return;
        return res.status(deletePrivateInput(req.params.id, user.id) ? 204 : 409).end();
    });
    /**
   * 创作失败时给用户看的一句话。
   *
   * 流水线拒绝（原料覆盖不足 / 配方校验不过 / 感觉结构不完整）都是「确定没建单」，
   * 必须让用户知道改哪里，而不是笼统地说「订单结果无法确认」。
   */
    function creationFailureMessage(code) {
        switch (String(code || '')) {
            case 'INSUFFICIENT_MATERIAL_COVERAGE':
                return '这段内容还不足以支撑一支完整配方：再多写一点具体的场景、感受或细节，然后重试。';
            case 'FORMULA_VALIDATION_FAILED':
                return '配方校验没通过，换个描述再试一次。';
            case 'FEELING_STRUCTURE_BLOCKED':
                return '这段描述里的感觉结构不够完整，补充一些具体的画面或情绪再试。';
            case 'RETRY_EXHAUSTED_OR_INPUT_MISSING':
                return '这次创作没能完成，请补充内容后重试。';
            case 'GENERATION_FAILED':
                return '这次生成没有成功，请稍后重试。';
            case 'PRESET_UNMATCHED_DEVELOPING':
                return '这段气味还没有现成配方，我们已为你开启新香研发。';
            default:
                return '这次创作没有完成，请调整内容后重试。';
        }
    }
    const submit = async (req, res) => {
        const user = res.locals.user;
        const input = prepareInput(req.body);
        if (!input.ok)
            return res.status(input.status).json({ error: input.error });
        const provided = (req.header('X-Idempotency-Key') || '').trim();
        if (provided && !/^[A-Za-z0-9._:-]{8,128}$/.test(provided))
            return res.status(400).json({ code: 'INVALID_IDEMPOTENCY_KEY' });
        const key = provided || crypto.randomUUID();
        const digest = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
        let job;
        try {
            job = submitCreation(user.id, digest, input, key);
        }
        catch (error) {
            if (error instanceof ModelLimitError)
                return error.respond(res);
            const message = error instanceof Error ? error.message : '';
            const code = ['IDEMPOTENCY_CONFLICT', 'CREATION_QUEUE_FULL'].includes(message) ? message : 'CREATION_STORAGE_UNAVAILABLE';
            if (code === 'CREATION_QUEUE_FULL') {
                res.setHeader('Retry-After', '60');
                return res.status(429).json({ ok: false, code, error: '正在创作的任务有点多，等一分钟再试一次' });
            }
            if (code === 'IDEMPOTENCY_CONFLICT')
                return res.status(409).json({ ok: false, code });
            return res.status(503).json({ ok: false, code });
        }
        const location = `/api/app/creations/${job.id}`;
        res.setHeader('Location', location);
        // V14 compatibility waits on the durable worker; disconnect never cancels the task.
        if (req.path === '/api/app/make' && req.header('Prefer') !== 'respond-async') {
            const configuredWait = Number(process.env.SUNSHINE_COMPAT_WAIT_MS || 300000);
            const deadline = Date.now() + (Number.isFinite(configuredWait) ? Math.max(0, Math.min(300000, configuredWait)) : 300000);
            while (Date.now() < deadline && !res.destroyed) {
                const current = getCreationJob(job.id, user.id);
                if (current.status === 'READY')
                    return res.status(201).json(current.response);
                if (['FAILED', 'INTERRUPTED'].includes(current.status))
                    return res.status(422).json({ ok: false, code: current.errorCode, creationId: job.id,
                        error: creationFailureMessage(current.errorCode), nearestPreset: current.nearestPreset ?? null });
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }
        return res.status(202).json({ creationId: job.id, creation: getCreationJob(job.id, user.id), statusUrl: location });
    };
    app.post('/api/app/make', requireUser, submit);
    app.post('/api/app/creations', requireUser, submit);
    /**
     * 下单做实物香水。
     *
     * 前提：已经买下配方（有资产）。把配方做成 5ml/10ml 滚珠香水油寄给客户。
     * 与配方单的区别：这是实物，付完款后还要走「制作 → 发货」，
     * 所以用 shippingStage 跟踪；客服填了快递单号客户就能看到。
     */
    app.post("/api/app/perfume", physicalDeliveryGate, requireUser, (req, res) => {
        const user = res.locals.user;
        const assetId = typeof req.body?.assetId === "string" ? req.body.assetId : "";
        const specId = typeof req.body?.specId === "string" ? req.body.specId : "";
        const addr = (req.body?.shipping ?? {});
        const asset = getAsset(assetId);
        if (!asset)
            return res.status(404).json({ error: "找不到这一支配方" });
        if (asset.ownerId !== user.id) {
            return res.status(403).json({ error: "这不是你的配方" });
        }
        const certificate = publicRecord(asset.certificateId);
        if (!physicalDeliveryAllowed(certificate?.boundary)) {
            return res.status(409).json({ code: "FORMULA_NOT_PRODUCTION_APPROVED", error: "该香配方尚未达到实体制作放行条件" });
        }
        const spec = PERFUME_SPECS.find((s) => s.id === specId);
        if (!spec)
            return res.status(400).json({ error: "请先选规格" });
        // 收货信息必填 —— 实物没地址发不了
        const receiver = String(addr.receiver ?? "").trim();
        const phone = String(addr.phone ?? "").trim();
        const detail = String(addr.detail ?? "").trim();
        if (!receiver)
            return res.status(400).json({ error: "请填收货人" });
        if (!/^1\d{10}$/.test(phone))
            return res.status(400).json({ error: "手机号要 11 位" });
        if (detail.length < 6)
            return res.status(400).json({ error: "地址再写详细点" });
        // 同一支配方不重复下单（待付款或还没做完的）
        const existing = ordersByUser(user.id).find((o) => o.kind === "PERFUME" && o.sourceAssetId === assetId
            && (o.status === "PENDING"
                || (o.status === "CONFIRMED" && o.shippingStage !== "DONE")));
        if (existing) {
            return res.status(409).json({
                error: "这一支已经在做了",
                order: orderView(existing),
            });
        }
        const order = createOrder({
            kind: "PERFUME",
            userId: user.id,
            amountCents: spec.amountCents,
            sourceAssetId: assetId,
            spec: spec.id,
            shipping: { receiver, phone, detail },
            shippingStage: "AWAITING",
            sourceText: `做成香水：${asset.name}`,
            sourceType: "TEXT",
            // 复用配方的名字与简介，实物卡上也显示这个
            certificateId: asset.certificateId,
            formulaFingerprint: asset.fingerprint,
            nameCandidates: [asset.name],
            tagline: asset.tagline,
            description: asset.description,
            cardTone: asset.cardTone,
            cover: asset.cover,
            identityStatus: "READY",
        });
        return res.status(201).json({ order: orderView(order), serviceQr: SERVICE_QR });
    });
    /** 规格表 —— 前端用来渲染选项。 */
    app.get("/api/app/perfume-specs", physicalDeliveryGate, (_req, res) => {
        res.json({ specs: PERFUME_SPECS });
    });
    // ── 问卷 ────────────────────────────────────────────────
    //
    app.get("/api/survey/status", attachUser, requireUser, (_req, res) => {
        const hit = hasAnswered(res.locals.userId);
        return res.set("Cache-Control", "private, no-store").json({
            answered: Boolean(hit), submittedAt: hit?.submittedAt ?? null,
        });
    });
    app.post("/api/survey/submit", attachUser, requireUser, (req, res) => {
        if (!req.is("application/json"))
            return res.status(415).json({ error: "请使用 JSON 提交" });
        if (req.body?.accountId && req.body.accountId !== res.locals.userId) {
            return res.status(403).json({ error: "当前登录账号已改变，请刷新后重新填写" });
        }
        const answers = req.body?.answers;
        if (!answers || typeof answers !== 'object' || Array.isArray(answers))
            return res.status(400).json({ error: "还没作答" });
        if (JSON.stringify(answers).length > 40_000)
            return res.status(413).json({ error: "答案太长了" });
        // 两条分支均须答完，避免不完整的请求占用账号唯一的提交机会。
        const filled = (v) => typeof v === 'string' && v.trim().length > 0;
        const multi = (v) => Array.isArray(v) && v.length > 0 && v.every(filled);
        const matrix = answers.q4;
        const main = ['q1', 'q5', 'q6', 'q9', 'q10'].every(k => filled(answers[k]))
            && ['q2', 'q3', 'q7', 'q8'].every(k => multi(answers[k]))
            && matrix && typeof matrix === 'object' && !Array.isArray(matrix)
            && Object.values(matrix).length === 6 && Object.values(matrix).every(filled);
        const extended = ['我现在就知道想拿什么来做，而且愿意试', '我有东西想做，但想先看真实案例', '我想先体验一次再决定'].includes(answers.q10);
        if (!main || !(extended ? ['q11', 'q12', 'q13'].every(k => filled(answers[k])) : multi(answers.q14)))
            return res.status(400).json({ error: "请完成全部问题后再提交" });
        const result = submitResponse({ userId: res.locals.userId, ip: clientIp(req), answers });
        if (!result.ok) {
            if ('duplicate' in result)
                return res.status(409).json({
                    code: "SURVEY_COMPLETED", error: "该账号已完成问卷", submittedAt: result.duplicate.submittedAt,
                });
            return res.status(503).json({ code: "PERSISTENCE_UNAVAILABLE", error: "问卷暂时无法保存，请稍后重试" });
        }
        return res.status(201).json({ ok: true, id: result.created.id, submittedAt: result.created.submittedAt });
    });
    /** 管理端：全部回答。 */
    app.get("/api/admin/survey", requireAdminLocal, (_req, res) => {
        const list = listResponses();
        return res.json({
            total: responseCount(),
            responses: list.map(surveyAdminView),
        });
    });
    /** 管理端：导出 CSV。 */
    app.get("/api/admin/survey.csv", requireAdminLocal, (_req, res) => {
        const rows = listResponses();
        // 收集所有出现过的答案键，作为列
        const allKeys = new Set();
        for (const r of rows)
            for (const k of Object.keys(r.answers))
                allKeys.add(k);
        const cols = ["id", "submittedAt", "ip", ...Array.from(allKeys).sort()];
        const cell = (v) => {
            const s = v == null ? "" : (typeof v === "string" ? v : JSON.stringify(v, null, 0));
            // CSV 转义：双引号翻倍，整体加引号
            return `"${String(s).replace(/"/g, '""')}"`;
        };
        const lines = [cols.map(cell).join(",")];
        for (const r of rows) {
            lines.push(cols.map((c) => {
                if (c === "id")
                    return cell(r.id);
                if (c === "submittedAt")
                    return cell(r.submittedAt);
                if (c === "ip")
                    return cell(r.ip);
                return cell(r.answers[c] ?? "");
            }).join(","));
        }
        // CRLF + BOM：Excel 打开中文才不乱码
        const csv = "\ufeff" + lines.join("\r\n");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="sunshine-survey-${Date.now()}.csv"`);
        return res.send(csv);
    });
    /** 充值下单。 */
    app.post("/api/app/topup", requireUser, (req, res) => {
        const user = res.locals.user;
        const tierId = String(req.body?.tierId ?? "");
        const tier = TOPUP_TIERS.find((t) => t.id === tierId);
        if (!tier)
            return res.status(400).json({ error: "先选个金额" });
        const order = createOrder({
            kind: "TOPUP",
            userId: user.id,
            amountCents: tier.amountCents,
            tierId: tier.id,
        });
        return res.status(201).json({ order: orderView(order), serviceQr: SERVICE_QR });
    });
    /** 我的订单列表。 */
    app.get("/api/me/orders", requireUser, (_req, res) => {
        const user = res.locals.user;
        const list = ordersByUser(user.id).map(orderView);
        // 客户要求分三档，这里直接给好计数，前端不用自己算
        return res.json({
            orders: list,
            counts: {
                unpaid: list.filter((o) => o.paymentStage === "UNPAID").length,
                paid: list.filter((o) => o.paymentStage === "REVIEW").length,
                review: list.filter((o) => o.paymentStage === "REVIEW").length,
            },
        });
    });
    /** 评价一个已付款的订单。 */
    app.post("/api/me/orders/:id/review", requireUser, (req, res) => {
        const user = res.locals.user;
        const order = getOrder(req.params.id);
        if (!order || order.userId !== user.id) {
            return res.status(404).json({ error: "找不到这个订单" });
        }
        if (order.status !== "CONFIRMED") {
            return res.status(400).json({ error: "还没付款，不能评价" });
        }
        if (order.reviewedAt) {
            return res.status(400).json({ error: "这一单已经评价过了" });
        }
        const rating = Number(req.body?.rating);
        if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: "请先打分" });
        }
        const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
        const updated = reviewOrder(order.id, rating, text);
        return res.json({ order: orderView(updated) });
    });
    /** 订单详情（客户端轮询用）。 */
    app.get("/api/app/orders/:id", requireUser, (req, res) => {
        const user = res.locals.user;
        const order = getOrder(req.params.id);
        if (!order || order.userId !== user.id) {
            return res.status(404).json({ error: "找不到这个订单" });
        }
        return res.json({ order: orderView(order), serviceQr: SERVICE_QR });
    });
    /** 取消自己的待确认订单。 */
    app.post("/api/app/orders/:id/cancel", requireUser, (req, res) => {
        const user = res.locals.user;
        const order = getOrder(req.params.id);
        if (!order || order.userId !== user.id) {
            return res.status(404).json({ error: "订单不存在" });
        }
        if (order.status !== "PENDING") {
            return res.status(400).json({ error: "这单处理过了，取消不了" });
        }
        const updated = updateOrder(order.id, {
            status: "CANCELLED",
            cancelledAt: new Date().toISOString(),
            cancelReason: "用户主动取消",
        });
        return res.json({ order: orderView(updated) });
    });
    // ── 资产 ────────────────────────────────────────────────
    /** 我的资产列表。 */
    app.get("/api/me/assets", requireUser, (_req, res) => {
        const user = res.locals.user;
        return res.json({
            assets: assetsByOwner(user.id).map((a) => ({
                id: a.id,
                name: a.name,
                tagline: a.tagline,
                description: a.description,
                certificateId: a.certificateId,
                cardTone: a.cardTone, cover: a.cover,
                listingId: a.listingId,
                createdAt: a.createdAt,
                /*
                  作品卡上要显示感受小标签（湿润 · 安静 · 清冷）。
                  直接给画像里的 high 值 —— 和作品页、和后台筛料用的是同一份，
                  不另算一遍，免得同一件作品在两个页面显示不同的感受。
                */
                feelings: (a.feelingProfile ?? [])
                    .flatMap((g) => g.high ?? [])
                    .filter((w, i, arr) => Boolean(w) && arr.indexOf(w) === i)
                    .slice(0, 4),
                /* V2「气味轨迹」：只给持有者自己的 24 维档位，用于在「我的」页画轨迹。 */
                feeling24D: publicRecord(a.certificateId)?.feeling24D ?? null,
                // Older works retain named high/low observations even without a 24D certificate.
                feelingProfile: (a.feelingProfile ?? []).map(({ label, high, low }) => ({ label, high, low })),
            })),
        });
    });
    app.get('/api/app/show/:token', (req, res) => {
        res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
        const work = readShowcase(req.params.token);
        return work ? res.json({ work }) : res.status(404).json({ error: '作品未公开或链接已失效' });
    });
    app.put('/api/app/assets/:id/showcase', requireUser, (req, res) => {
        res.set('Cache-Control', 'private, no-store');
        const enabled = req.body?.enabled;
        if (typeof enabled !== 'boolean')
            return res.status(400).json({ error: '请指定展示状态' });
        const result = setShowcase(req.params.id, res.locals.userId, enabled);
        return result ? res.json(result) : res.status(404).json({ error: '找不到作品' });
    });
    /** 资产详情。带上 isOwner，前端据此决定是否显示「更换封面 / 上架」。 */
    app.get("/api/app/assets/:id", requireUser, (req, res) => {
        const user = res.locals.user;
        const asset = getAsset(req.params.id);
        if (!asset)
            return res.status(404).json({ error: "找不到这支" });
        if (asset.ownerId !== user.id) {
            return res.status(403).json({ code: "FORBIDDEN", error: "无权访问该作品" });
        }
        return res.json({ asset: publicAsset(asset, { viewerId: user.id, includeOwnerPrivate: true }) });
    });
    /** 更换封面（名字与简介不可改，只能改图）。 */
    app.patch("/api/app/assets/:id/cover", requireUser, (req, res) => {
        const user = res.locals.user;
        const asset = getAsset(req.params.id);
        if (!asset)
            return res.status(404).json({ error: "资产不存在" });
        if (asset.ownerId !== user.id)
            return res.status(403).json({ error: "这不是你的，换不了" });
        const cover = String(req.body?.cover ?? "");
        if (cover.startsWith("data:image/")) {
            // 自定义上传：目前只接受小图，转存为 data URL 存盘
            if (cover.length > 900_000) {
                return res.status(413).json({ error: "图片别超过 600KB" });
            }
            const updated = updateAsset(asset.id, { cover });
            return res.json({ asset: publicAsset(updated, { viewerId: user.id, includeOwnerPrivate: true }) });
        }
        if (!PRESET_COVERS.includes(cover)) {
            return res.status(400).json({ error: "挑一张封面，或者传一张" });
        }
        const updated = updateAsset(asset.id, { cover });
        return res.json({ asset: publicAsset(updated, { viewerId: user.id, includeOwnerPrivate: true }) });
    });
    // ── 市场（交易系统预留：完整数据结构与上架流程，成交仍走客服确认）──
    /** 市场列表。未登录也能浏览；登录后能看出哪些是自己的。 */
    app.get("/api/market", (_req, res) => {
        const viewerId = res.locals.userId;
        const listings = listAssets()
            .filter((a) => a.listingId)
            .map((a) => publicAsset(a, { includeSeller: true, viewerId: viewerId ?? undefined }));
        return res.json({ listings, count: listings.length });
    });
    /** 上架自己的资产。 */
    app.post("/api/market/listings", requireUser, (req, res) => {
        const user = res.locals.user;
        const assetId = String(req.body?.assetId ?? "");
        const asset = getAsset(assetId);
        if (!asset)
            return res.status(404).json({ error: "资产不存在" });
        if (asset.ownerId !== user.id)
            return res.status(403).json({ error: "这不是你的，挂不了" });
        if (asset.listingId)
            return res.status(400).json({ error: "这支已经挂出去了" });
        const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 200) : "";
        const cover = typeof req.body?.cover === "string" && req.body.cover ? String(req.body.cover) : asset.cover;
        const updated = updateAsset(asset.id, {
            listingId: `ls_${Date.now().toString(36)}`,
            note: note || undefined,
            cover,
        });
        return res.status(201).json({ asset: publicAsset(updated, { viewerId: user.id, includeOwnerPrivate: true }) });
    });
    /** 下架。 */
    app.delete("/api/market/listings/:assetId", requireUser, (req, res) => {
        const user = res.locals.user;
        const asset = getAsset(req.params.assetId);
        if (!asset)
            return res.status(404).json({ error: "资产不存在" });
        if (asset.ownerId !== user.id)
            return res.status(403).json({ error: "这不是你的，下不了" });
        const updated = updateAsset(asset.id, { listingId: null });
        return res.json({ asset: publicAsset(updated, { viewerId: user.id, includeOwnerPrivate: true }) });
    });
    /**
     * 购买在售资产。
     *
     * 交易系统为预留阶段：这里只做「余额校验 + 生成待确认订单」，
     * 真正的所有权转移在客服确认时发生。
     */
    app.post("/api/market/:assetId/buy", requireUser, (req, res) => {
        const result = purchaseListedAsset(res.locals.user.id, req.params.assetId);
        return res.status(201).json({ order: orderView(result.order), serviceQr: SERVICE_QR });
    });
    /** 资产公开视图 —— 永不包含配方成分。 */
    function publicAsset(asset, opts = {}) {
        const a = asset;
        const isOwner = Boolean(opts.viewerId && a.ownerId === opts.viewerId);
        const seller = opts.includeSeller ? findById(a.ownerId) : undefined;
        const view = {
            id: a.id,
            name: a.name,
            tagline: a.tagline,
            description: a.description,
            cardTone: a.cardTone, cover: a.cover,
            listingId: a.listingId,
            note: a.note ?? null,
            createdAt: a.createdAt,
            priceCents: a.listingId ? FORMULA_PRICE_CENTS : null,
            price: a.listingId ? (FORMULA_PRICE_CENTS / 100).toFixed(2) : null,
            seller: seller ? { username: seller.username, uid: seller.uid } : null,
            /** 只有持有者能看到管理按钮。 */
            isOwner,
        };
        if (isOwner && opts.includeOwnerPrivate) {
            view.showcasePath = showcasePath(a.id);
            const certificate = publicRecord(a.certificateId);
            Object.assign(view, {
                certificateId: a.certificateId,
                fingerprint: a.fingerprint,
                feelingProfile: a.feelingProfile,
                interpretation: a.interpretation ?? null,
                sourceText: a.sourceText ?? null,
                feeling24D: certificate?.feeling24D ?? null,
                inferredFeeling24D: certificate?.inferredFeeling24D ?? null,
                feelingOrigins: certificate?.feelingOrigins ?? null,
                dimensionEvidence: certificate?.dimensionEvidence ?? [],
                inputSources: certificate?.inputSources ?? [],
                sourceManifest: certificate?.sourceManifest ?? [],
                materialRoles: certificate?.materialRoles ?? [],
                evidenceStatus: certificate?.evidenceStatus ?? "INSUFFICIENT",
                structureSummary: certificate?.structureSummary ?? {},
                dimensionCoverage: certificate?.dimensionCoverage ?? {},
                formulaAssessment: certificate?.formulaAssessment ?? null,
                evidence_refs: Array.isArray(certificate?.evidence_refs)
                    ? certificate.evidence_refs
                    : [],
                supplementalReviews: publicCertificateReviews(a.certificateId, a.id),
            });
        }
        return view;
    }
    // ── 管理端：订单确认 ────────────────────────────────────
    /**
     * 取一张订单的配方明细 —— 客服照着这个下料。
     *
     * 这是**唯一**把配方内容发出去的地方，且只对管理端开放。
     * 客户端任何接口都拿不到 sealed。
     */
    app.get("/api/admin/app-formula/:certificateId", requireAdminLocal, (req, res) => {
        const sealed = sealedRecord(req.params.certificateId);
        if (!sealed)
            return res.status(404).json({ error: "没有这个配方的记录" });
        const cert = publicRecord(req.params.certificateId);
        const sortedIngredients = sealed.ingredients
            .slice()
            .sort((a, b) => b.percentage - a.percentage);
        const sealedExt = sealed;
        const hasEngineGuides = Boolean(sealedExt.batch_guides && typeof sealedExt.batch_guides === "object"
            && Array.isArray(sealedExt.sop_steps) && sealedExt.sop_steps.length > 0);
        // 兜底兼容：历史旧作品若尚未写入 batch_guides / sop_steps，
        // 按 15% 香精 + 85% 扩香基液、0.03g/滴 自动换算 10ml / 30ml / 50ml 下料单。
        const concentrateRatio = 0.15;
        const carrierRatio = 0.85;
        const gramsPerDrop = 0.03;
        const fallbackDiffuserSystem = {
            carrier_name: "无火香薰专用扩香基液（MMB / DPM 环保挥发溶剂）",
            concentrate_ratio_pct: 15,
            carrier_ratio_pct: 85,
            grams_per_drop: gramsPerDrop,
            note: "当前为历史配方兜底换算（按 15% 香精 + 85% 扩香基液、0.03g/滴估算）",
        };
        const buildBatchGuide = (volumeMl) => {
            const totalWeightG = Number(volumeMl.toFixed(2));
            const concentrateWeightG = Number((totalWeightG * concentrateRatio).toFixed(2));
            const carrierWeightG = Number((totalWeightG * carrierRatio).toFixed(2));
            const items = sortedIngredients.map((ing) => {
                const pct = Number(ing.percentage) || 0;
                const weightG = Number(((concentrateWeightG * pct) / 100).toFixed(3));
                const drops = Math.max(1, Math.round(weightG / gramsPerDrop));
                return {
                    material_id: ing.materialId,
                    name: ing.name,
                    role: ing.role ?? "SUPPORT",
                    percentage: Number(pct.toFixed(3)),
                    weight_g: weightG,
                    drops,
                };
            });
            return {
                volume_ml: volumeMl,
                total_weight_g: totalWeightG,
                concentrate_weight_g: concentrateWeightG,
                carrier_weight_g: carrierWeightG,
                total_drops: items.reduce((acc, item) => acc + item.drops, 0),
                ingredients: items,
            };
        };
        const fallbackBatchGuides = {
            "10ml": buildBatchGuide(10),
            "30ml": buildBatchGuide(30),
            "50ml": buildBatchGuide(50),
        };
        const fallbackSopSteps = [
            "01 器皿清洁与去皮：取洁净干燥烧杯置于 0.01g 精密电子秤上，按归零（Tare）键。",
            "02 称取核心香基：按当前瓶型下料表由多到少依次滴加/称取各支香基原料，每加入一支核对一次累计克重。",
            "03 预混香精浓缩液：轻柔顺时针晃动烧杯 20–30 秒，使各香基充分融合均匀，无挂壁分层。",
            "04 注入扩香基液：缓缓倒入对应克重的无火香薰扩香基液（占总量 85%），温和搅拌至澄澈透明。",
            "05 灌装静置熟化：缓慢注入洁净香薰瓶并旋紧内塞，贴上档案编号标签，避光静置熟化 24–72 小时后插藤条使用。",
        ];
        return res.json({
            certificateId: req.params.certificateId,
            displayCode: cert?.displayCode ?? "",
            materialCount: sortedIngredients.length,
            totalPercentage: sealed.totalPercentage,
            designIntent: sealed.designIntent,
            preset_match: sealedExt.preset_match ?? null,
            // 原料与配比 —— 仅供制作使用
            ingredients: sortedIngredients,
            diffuser_system: hasEngineGuides ? sealedExt.diffuser_system : fallbackDiffuserSystem,
            batch_guides: hasEngineGuides ? sealedExt.batch_guides : fallbackBatchGuides,
            sop_steps: hasEngineGuides ? sealedExt.sop_steps : fallbackSopSteps,
            fallbackComputed: !hasEngineGuides,
        });
    });
    /**
     * 更新实物单的发货状态。
     *
     * 客服的动作都在这里：
     *   MAKING  开始制作（真实需要静置 3–5 天）
     *   SHIPPED 发货 —— 必须填快递公司 + 单号，客户才查得到
     *   DONE    完成
     */
    app.post("/api/admin/app-orders/:id/shipping", physicalDeliveryGate, requireAdminLocal, (req, res) => {
        const order = getOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "找不到这个订单" });
        if (order.kind !== "PERFUME") {
            return res.status(400).json({ error: "这不是实物订单" });
        }
        if (order.status !== "CONFIRMED") {
            return res.status(400).json({ error: "还没确认收款，先点通过" });
        }
        const stageRaw = String(req.body?.stage ?? "");
        const stage = ["MAKING", "SHIPPED", "DONE"]
            .find((s) => s === stageRaw);
        if (!stage)
            return res.status(400).json({ error: "发货状态不对" });
        const patch = { shippingStage: stage };
        // 发货必须带单号 —— 否则客户看到「已发货」却查不到东西
        if (stage === "SHIPPED") {
            const carrier = String(req.body?.carrier ?? "").trim().slice(0, 40);
            const tracking = String(req.body?.trackingNumber ?? "").trim().slice(0, 80);
            if (!carrier)
                return res.status(400).json({ error: "请填快递公司" });
            if (!tracking)
                return res.status(400).json({ error: "请填快递单号" });
            patch.carrier = carrier;
            patch.trackingNumber = tracking;
            patch.shippedAt = new Date().toISOString();
        }
        else {
            // 回退阶段（例如发货后发现单号填错）必须把单号清掉，
            // 否则客户会看到「制作中」却挂着一个快递单号 —— 自相矛盾。
            // 实测确认过这个 bug。
            patch.carrier = null;
            patch.trackingNumber = null;
            patch.shippedAt = null;
        }
        const note = String(req.body?.shippingNote ?? "").trim().slice(0, 300);
        if (note)
            patch.shippingNote = note;
        const updated = updateOrder(order.id, patch);
        return res.json({ order: orderView(updated) });
    });
    /** 订单总览（含客户视角完整档案，严格仅限已鉴权管理端）。 */
    app.get("/api/admin/app-orders", requireAdminLocal, (_req, res) => {
        let presetsList = [];
        try {
            const serverDir = path.dirname(fileURLToPath(import.meta.url));
            const presetFile = path.join(serverDir, "..", "pipeline", "knowledge", "PRESET_SCENTS_LIBRARY.json");
            if (fs.existsSync(presetFile)) {
                const doc = JSON.parse(fs.readFileSync(presetFile, "utf-8"));
                presetsList = Array.isArray(doc.presets) ? doc.presets : [];
            }
        }
        catch {
            presetsList = [];
        }
        const auraColor = (scentFamily, aura) => {
            const hint = `${scentFamily ?? ""} ${aura ?? ""}`.toLowerCase();
            if (/(水生|海盐|海洋|清冷|ocean|mist)/.test(hint))
                return "#102336";
            if (/(木质|雪松|檀香|沉香|乌木|obsidian)/.test(hint))
                return "#261C16";
            if (/(花香|玫瑰|栀子|茉莉|小苍兰|pink|rose)/.test(hint))
                return "#331520";
            if (/(柑橘|果香|白桃|甜调|琥珀|amber|sunset|peach)/.test(hint))
                return "#3B2412";
            return "#0F291E";
        };
        const fmtDateDot = (iso) => {
            const d = iso ? new Date(iso) : new Date();
            if (Number.isNaN(d.getTime()))
                return "";
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const day = String(d.getDate()).padStart(2, "0");
            return `${y}.${m}.${day}`;
        };
        return res.json({
            stats: orderStats(),
            orders: listOrders().map((o) => {
                const asset = (o.assetId ? getAsset(o.assetId) : undefined)
                    ?? (o.certificateId ? assetByCertificate(o.certificateId) : undefined);
                const sealed = o.certificateId ? sealedRecord(o.certificateId) : undefined;
                const sealedExt = sealed;
                const presetMatch = (sealedExt?.preset_match && typeof sealedExt.preset_match === "object")
                    ? sealedExt.preset_match
                    : undefined;
                const workName = asset?.name ?? o.nameCandidates?.[0] ?? (presetMatch?.name ? String(presetMatch.name) : null);
                const matchedPreset = presetsList.find((p) => (presetMatch?.preset_id && p.preset_id === presetMatch.preset_id)
                    || (o.certificateId && String(o.certificateId).toUpperCase().includes(String(p.preset_id || "").toUpperCase()))
                    || (workName && p.name === workName));
                const cert = o.certificateId ? publicRecord(o.certificateId) : undefined;
                const keywords = Array.from(new Set([
                    ...(asset?.interpretation?.feelings ?? []),
                    ...((asset?.feelingProfile ?? o.feelingProfile ?? cert?.feelingProfile ?? []).flatMap((g) => g.high ?? [])),
                ])).slice(0, 6);
                const scentFamily = matchedPreset?.scent_family
                    ?? presetMatch?.scent_family
                    ?? (keywords.slice(0, 3).join(" ") || null);
                const empathyText = asset?.description
                    ?? asset?.interpretation?.translation
                    ?? o.description
                    ?? matchedPreset?.story
                    ?? null;
                const interpretation = (asset?.interpretation?.translation && asset.interpretation.translation !== empathyText
                    ? asset.interpretation.translation
                    : asset?.interpretation?.source) ?? null;
                return {
                    ...orderView(o),
                    userId: o.userId,
                    username: findById(o.userId)?.username ?? "(已注销)",
                    uid: findById(o.userId)?.uid ?? "-",
                    sourceText: o.sourceText ?? asset?.sourceText ?? null,
                    nameCandidates: o.nameCandidates ?? null,
                    tagline: asset?.tagline ?? o.tagline ?? null,
                    certificateId: o.certificateId ?? null,
                    assetId: asset?.id ?? o.assetId ?? null,
                    customerView: {
                        assetId: asset?.id ?? o.assetId ?? null,
                        sourceText: o.sourceText ?? asset?.sourceText ?? null,
                        name: workName,
                        cardTone: asset?.cardTone ?? o.cardTone,
                        scentFamily,
                        themeColor: auraColor(scentFamily ?? undefined, matchedPreset?.aura),
                        tagline: asset?.tagline ?? o.tagline ?? null,
                        quote: asset?.interpretation?.quote ?? (o.sourceText ? o.sourceText.slice(0, 42) : null),
                        story: empathyText,
                        empathyText,
                        interpretation,
                        notes: matchedPreset?.notes_pyramid ?? null,
                        keywords,
                        dateText: fmtDateDot(asset?.createdAt ?? o.createdAt),
                    },
                };
            }),
        });
    });
    /**
     * 确认订单 —— 客服线下收款后点这里。
     *
     * 充值的钱进余额；购买的配方生成资产并扣款。
     */
    app.post("/api/admin/app-orders/:id/confirm", requireAdminLocal, async (req, res) => {
        const order = getOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        if (order.status === "CONFIRMED")
            return res.status(400).json({ error: "这单已经通过了" });
        if (order.status === "CANCELLED")
            return res.status(400).json({ error: "这单已经取消了" });
        /*
          走统一交付入口。
    
          这段原本自己 createAsset，与支付宝回调各写一份 ——
          改成自动确认后，回调那条路径漏了建资产，
          结果钱收了、订单显示已付款，但「我的配方」是 0。
          交付只保留一条路径，避免再次分叉。
        */
        const result = fulfilOrder(order.id, "admin");
        if (!result.ok)
            return res.status(400).json({ error: result.error });
        return res.json({
            order: orderView(result.order),
            ...(result.asset ? { asset: result.asset } : {}),
            ...(order.kind === "TOPUP" && findById(order.userId)
                ? { user: publicUser(findById(order.userId)) }
                : {}),
        });
    });
    /** 取消订单（管理端）。 */
    app.post("/api/admin/app-orders/:id/cancel", requireAdminLocal, (req, res) => {
        const order = getOrder(req.params.id);
        if (!order)
            return res.status(404).json({ error: "订单不存在" });
        const reason = String(req.body?.reason ?? "客服取消").slice(0, 200);
        const updated = updateOrder(order.id, {
            status: "CANCELLED",
            cancelledAt: new Date().toISOString(),
            cancelReason: reason,
        });
        return res.json({ order: orderView(updated) });
    });
    /** 管理端资产总览。 */
    app.get("/api/admin/app-assets", requireAdminLocal, (_req, res) => {
        const all = listAssets();
        return res.json({
            count: all.length,
            assets: all.map((a) => ({
                ...publicAsset(a),
                certificateId: a.certificateId,
                ownerId: a.ownerId,
                owner: findById(a.ownerId)?.username ?? "(已注销)",
            })),
        });
    });
    /** 提交新香许愿报告（无对应成品香时触发）。 */
    app.post("/api/app/scent-wishes", (req, res) => {
        const promptText = String(req.body?.promptText ?? "").trim().slice(0, 600);
        if (!promptText) {
            return res.status(400).json({ error: "请填写你想要的气味灵感" });
        }
        const expectedDirections = Array.isArray(req.body?.expectedDirections)
            ? req.body.expectedDirections.map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 8)
            : [];
        const budgetTier = String(req.body?.budgetTier ?? "").trim().slice(0, 80);
        const contact = String(req.body?.contact ?? "").trim().slice(0, 120);
        const nearestPresetId = req.body?.nearestPresetId ? String(req.body.nearestPresetId).trim().slice(0, 40) : null;
        const nearestPresetName = req.body?.nearestPresetName ? String(req.body.nearestPresetName).trim().slice(0, 60) : null;
        const userId = res.locals.userId ?? null;
        const id = `wish_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
        const wishCode = `WISH-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
        const rec = {
            id,
            wishCode,
            userId,
            promptText,
            expectedDirections,
            budgetTier,
            contact,
            nearestPresetId,
            nearestPresetName,
            createdAt: new Date().toISOString(),
        };
        scentWishes.set(id, rec);
        return res.status(201).json({ ok: true, wish: rec });
    });
    /** 管理端查看「新香许愿池」。 */
    app.get("/api/admin/scent-wishes", requireAdminLocal, (_req, res) => {
        const list = Array.from(scentWishes.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return res.json({ count: list.length, wishes: list });
    });
    /**
     * 管理端专属：读取 18 支真实可调成品香配方（含 10/30/50ml 克数/滴数与 SOP）
     * 与 29 种真实采购原料库存（31 瓶 + 挥发液）。严格鉴权，绝不向顾客端暴露。
     */
    app.get("/api/admin/preset-library", requireAdminLocal, (_req, res) => {
        try {
            const serverDir = path.dirname(fileURLToPath(import.meta.url));
            const knowledgeDir = path.join(serverDir, "..", "pipeline", "knowledge");
            const presetFile = path.join(knowledgeDir, "PRESET_SCENTS_LIBRARY.json");
            const materialFile = path.join(knowledgeDir, "REAL_PURCHASED_MATERIALS.json");
            const presetsDoc = fs.existsSync(presetFile)
                ? JSON.parse(fs.readFileSync(presetFile, "utf-8"))
                : { presets: [] };
            const materialsDoc = fs.existsSync(materialFile)
                ? JSON.parse(fs.readFileSync(materialFile, "utf-8"))
                : { materials: [], carrier: null, summary: null };
            return res.json({
                presetCount: Array.isArray(presetsDoc.presets) ? presetsDoc.presets.length : 0,
                presets: presetsDoc.presets ?? [],
                materialsSummary: materialsDoc.summary ?? null,
                carrier: materialsDoc.carrier ?? null,
                materials: materialsDoc.materials ?? [],
            });
        }
        catch (e) {
            return res.status(500).json({ error: e instanceof Error ? e.message : "读取配方库失败" });
        }
    });
}
/**
 * 管理端鉴权：复用现有 admin 会话。为避免循环依赖，
 * 这里用动态导入的 requireAdmin 包装一层。
 */
function requireAdminLocal(req, res, next) {
    void (async () => {
        const mod = await import("./admin-auth.js");
        mod.requireAdmin(req, res, next);
    })();
}
export { assetByCertificate, publicRecord };
