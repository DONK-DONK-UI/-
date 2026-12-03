/**
 * 配方命名与感觉简介生成。
 *
 * 规则
 * ----
 * - 名字由感觉画像驱动，不由配方成分决定（成分是保密的）。
 * - 简介描述「做出来之后闻起来是什么感觉」，同样面向感觉，不透露成分。
 * - 优先调用模型生成更有质感的候选；模型不可用时用本地模板兜底，
 *   保证流程永远不会因为模型问题而卡住。
 */
import { cpaCall, cpaConfigured } from "./cpa.js";

/** 感觉维度 → 中文意象词，用于本地兜底组名。 */
const FEELING_WORDS: Record<string, { noun: string[]; adj: string[] }> = {
  清透感: { noun: ["空", "璃", "霁"], adj: ["通透", "澄澈", "薄明"] },
  鲜活感: { noun: ["苔", "露", "芽"], adj: ["青翠", "鲜活", "初生"] },
  温度感: { noun: ["烬", "炉", "昼"], adj: ["温润", "暖融", "微温"] },
  质地感: { noun: ["绒", "绸", "砂"], adj: ["绵密", "柔滑", "细砂"] },
  花色感: { noun: ["蕊", "庭", "枝"], adj: ["含露", "半开", "初绽"] },
  情绪感: { noun: ["眠", "忆", "静"], adj: ["安眠", "旧忆", "静默"] },
};

const TIME_WORDS = ["清晨", "正午", "黄昏", "深夜", "雨后", "初雪", "夏末", "春分"];

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function hashSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

/**
 * 本地模板兜底命名。基于感觉画像里的突出维度组合出一个名字。
 */
export function templateNames(
  feelingProfile: Array<{ label: string; high: string[]; low?: string[] }>,
  seedText: string,
): string[] {
  const seed = hashSeed(seedText);
  const dominant = feelingProfile.filter((g) => g.high.length > 0);
  const primary = dominant[0]?.label ?? "情绪感";
  const secondary = dominant[1]?.label ?? primary;

  const p = FEELING_WORDS[primary] ?? FEELING_WORDS.情绪感;
  const s = FEELING_WORDS[secondary] ?? FEELING_WORDS.情绪感;
  const time = pick(TIME_WORDS, seed);

  const firstHigh = feelingProfile.find((g) => g.high.length)?.high[0] ?? "静谧";

  return [
    `${pick(p.adj, seed)}${pick(s.noun, seed + 7)}`,
    `${time}的${firstHigh}`,
    `${pick(p.noun, seed + 3)}${pick(s.adj, seed + 11)}`,
    `${firstHigh}${pick(s.noun, seed + 5)}`,
    `${pick(p.adj, seed + 13)}${pick(s.noun, seed + 17)}`,
  ].map((n) => n.trim()).filter(Boolean);
}

interface ModelNameResult {
  names: string[];
  tagline: string;
  description: string;
}

/**
 * 让模型根据感觉画像起名并写简介。
 * 失败时抛错，由调用方回退到模板。
 */
async function modelName(
  feelingProfile: Array<{ label: string; high: string[]; low: string[] }>,
  sourceText: string,
  taskId?: string,
  inputDigest?: string,
): Promise<ModelNameResult> {
  const profileText = feelingProfile
    .filter((g) => g.high.length || g.low.length)
    .map((g) => `${g.label}：${g.high.length ? g.high.join("、") : "—"}${g.low.length ? `（克制 ${g.low.join("、")}）` : ""}`)
    .join("\n");

  const prompt = `你是一位香水命名师。下面是这支香水的气味画像：

${profileText}

${sourceText ? `用户的原始描述：「${sourceText}」\n` : ""}
请完成三件事，用 JSON 输出：

1. "names"：给 5 个中文名字候选。要求：
   - 每个 2–6 个字，像人取的名字，有画面感，不要文绉绉
   - 不要出现「香」「调」「配方」「香水」这类词
   - 不要出现具体原料名（客户看不到配方）
   - 5 个之间风格要有差异，不要全是「X的Y」句式
   - 避免生僻字，念着要顺口

2. "tagline"：作品页最显眼的那一句**气味描述**，15–30 字。
   - 要有画面感、像诗，写「闻起来的世界」而不是介绍产品
   - 可以用「、」并列两三个意象，结尾落在一个具体的感受上
   - 例：「雨后的空气、潮湿的树皮，和一点远处的冷意。」
   - 不要广告腔；不要「仿佛」「令人」「交织」「氤氲」「宛如」这类词
   - 不要出现具体原料名，不要出现「香」「调」「配方」这类词

3. "description"：一段 60–110 字，接着说这支气味前中后怎么变、什么场合用。
   同样只写闻起来的感觉，不写成分、不写工艺。

只输出 JSON，格式：
{"names":["名1","名2","名3","名4","名5"],"tagline":"...","description":"..."}`;

  /*
    不显式指定 maxTokens。

    以前写死 1000，是按「非推理模型」估的：正文 5 个名字 + 简介约 300 token。
    换成 deepseek-flash 之后它是推理模型，会先写 reasoning_content 再给正文，
    1000 经常被推理整段吃掉、正文为空 —— 表现是名字悄悄退回模板，
    页面上看不出来，但产出质量掉了（实测就是这么掉的）。
    现在统一用 CPA_MAX_TOKENS（默认 4000）；真不够时 cpa.ts 还会翻 3 倍再试一次。
  */
  const raw = await cpaCall(prompt, { taskId, operation: 'naming', inputDigest });
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("MODEL_NO_JSON");
  const parsed = JSON.parse(match[0]) as Record<string, unknown>;

  const names = Array.isArray(parsed.names)
    ? parsed.names.map((n) => String(n).trim()).filter(Boolean).slice(0, 8)
    : [];
  if (!names.length) throw new Error("MODEL_NO_NAMES");

  return {
    names,
    tagline: String(parsed.tagline ?? "").trim().slice(0, 200),
    description: String(parsed.description ?? "").trim().slice(0, 800),
  };
}

export interface Identity {
  nameCandidates: string[];
  tagline: string;
  description: string;
  generatedBy: "model" | "template";
}

/**
 * 生成配方身份（名字候选 + 简介）。
 *
 * 模型失败时用模板兜底 —— 名字不能因为模型抖动就生成不出来。
 */
export async function generateIdentity(
  feelingProfile: Array<{ label: string; high: string[]; low: string[] }>,
  sourceText: string,
  taskId?: string,
  inputDigest?: string,
): Promise<Identity> {
  const fallbackNames = templateNames(feelingProfile, sourceText);

  if (cpaConfigured()) {
    try {
      const m = await modelName(feelingProfile, sourceText, taskId, inputDigest);
      return {
        // 模型候选在前，模板候选兜底（避免全部重名时无解）
        nameCandidates: [...m.names, ...fallbackNames],
        tagline: m.tagline || fallbackTagline(feelingProfile),
        description: m.description || fallbackDescription(feelingProfile),
        generatedBy: "model",
      };
    } catch {
      /* 落到模板 */
    }
  }

  return {
    nameCandidates: fallbackNames,
    tagline: fallbackTagline(feelingProfile),
    description: fallbackDescription(feelingProfile),
    generatedBy: "template",
  };
}

/**
 * 模板版「气味描述」。
 *
 * 作品页把它当重点展示，所以这里也要有画面感 ——
 * 但不能编造原料或工艺，只能用画像里真实存在的维度词做意象拼接。
 */
function fallbackTagline(profile: Array<{ label: string; high: string[]; low?: string[] }>): string {
  const highs = profile.flatMap((g) => g.high);
  const lows = profile.flatMap((g) => g.low ?? []);
  if (!highs.length) return "淡淡的，干净的，靠近才闻得到。";

  const [a, b, c] = highs;
  // 两个意象并列 + 一句收尾：比单纯罗列维度词更像一句描述
  const scene = [a, b].filter(Boolean).join("、");
  const tail = c
    ? `还有一点${c}`
    : lows.length ? `把${lows[0]}收得很轻` : "慢慢停下";
  return `${scene}，${tail}。`;
}

function fallbackDescription(profile: Array<{ label: string; high: string[]; low?: string[] }>): string {
  const parts = profile
    .filter((g) => g.high.length)
    .map((g) => g.high.join("、"));
  if (!parts.length) return "比较简单的一支，什么场合都不出错。";
  const opening = parts[0] ?? "";
  const later = parts.slice(1, 3).join("、");
  return later
    ? `刚喷上是${opening}，过一会儿${later}慢慢出来。不吵，靠近才闻得到，适合平时自己用。`
    : `主要就是${opening}，一条线走到底。不复杂，但耐闻。`;
}
