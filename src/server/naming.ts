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

export interface EmpathyContext {
  /** 若命中预制成品香，提供其公开的三阶香调（绝不含底层配比克重），让情绪回应能准确落在对应香调上。 */
  presetName?: string;
  notesPyramid?: { top?: string; heart?: string; base?: string };
  /** 回头客记忆：上一支作品的一句精简背景（只读历史，无则省略）。 */
  previousWorkHint?: string;
}

/**
 * 让模型根据感觉画像起名并写高共鸣「写给你的此刻」短文。
 * 失败时抛错，由调用方回退到模板。
 */
async function modelName(
  feelingProfile: Array<{ label: string; high: string[]; low: string[] }>,
  sourceText: string,
  taskId?: string,
  inputDigest?: string,
  context?: EmpathyContext,
): Promise<ModelNameResult> {
  const profileText = feelingProfile
    .filter((g) => g.high.length || g.low.length)
    .map((g) => `${g.label}：${g.high.length ? g.high.join("、") : "—"}${g.low.length ? `（克制 ${g.low.join("、")}）` : ""}`)
    .join("\n");

  const presetLabel = context?.presetName ? `《${context.presetName}》` : "";
  const notesLine = context?.notesPyramid
    ? `本次选中的室内无火香薰${presetLabel}气味元素（仅作选词参考，严禁按“前调/中调/后调”背说明书）：${[context.notesPyramid.top, context.notesPyramid.heart, context.notesPyramid.base].filter(Boolean).join("、")}\n`
    : "";
  const historyLine = context?.previousWorkHint
    ? `用户主动提到了上一支香：${context.previousWorkHint}\n`
    : "";

  const prompt = `你是西安本地一家无火香薰工作室的主理人，面对的顾客主要是西安的大学生和年轻上班族，正在像朋友聊天一样顺嘴推荐一支摆在宿舍、书桌或卧室里的【室内无火香薰】。下面是这支香薰的气味画像：

${profileText}

${sourceText ? `用户当下的状态与场景：\n${sourceText}\n` : ""}${notesLine}${historyLine}
请完成三件事，用 JSON 输出：

1. "names"：给 5 个中文名字候选（2–6 字，自然有画面感，不带“香/调/配方/香水”和工业术语，避免生僻字）。

2. "tagline"：一句话概括这支室内无火香薰在屋里的体感（12–24 字，口语自然，无冒号/破折号/双引号）。

3. "description"（主手记，严格 45–75 字，只写 2 句话！像微信给朋友顺嘴回消息一样自然）：
   - 第一句：直接点出西安本地日常环境或当下状态的真实体感（例如西安秋冬连阴雨的湿冷、冬天宿舍暖气开太足的燥闷、自习室熬夜刷题/写代码，严禁用“看你写/你提到/我读到了”开头，严禁“十三朝古都/大唐/兵马俑/网红打卡”等景区宣传腔）。
   - 第二句：直接说这支【室内无火香薰】${presetLabel}摆在屋里实际闻起来什么感觉、怎么解这个劲（暖木/花香写放松踏实，草木/茶香写清神解闷）。允许长短句不工整，说完就停，严禁结尾升华鸡汤。
   - 【硬性黑名单，全文命中数必须为 0】严禁出现：“最忌讳”“最怕甜得发腻”“不抢戏”“空气是透亮的”“恰到好处”“仿佛”“宛如”“一丝”“一抹”“交织”“治愈”“温柔地”“陪你”“贴着皮肤”“手腕”“喷在”“前调/中调/后调”“表面……其实……”“并非……而是……”。未提供上一支香信息时严禁提“上一支”。
   - 【标点】严禁使用冒号（：）、破折号（——）、双引号（“”），禁止排比。

【微信顺嘴回消息式 Few-Shot 示范（严格 2 句、45–75 字）】
- 示范 1（《雨后松林》）：
  西安一下连阴雨屋里又冷又潮，背单词很容易越看越烦。这支《雨后松林》带点冷杉和湿树叶的清苦劲，闻着不腻，刚好把屋里那股闷压下去。
- 示范 2（《白茶清欢》）：
  冬天宿舍暖气开太足，半夜写代码脑子容易发木。《白茶清欢》就是干净微凉的茶汤味，闻着清净，不会甜得头晕。
- 示范 3（《微醺玫瑰与雪松》）：
  忙完一摊子事回宿舍其实不想再被浓味刺激，就想松口气。《微醺玫瑰与雪松》把玫瑰压得很低，靠雪松兜底，暖融融的。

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
  context?: EmpathyContext,
): Promise<Identity> {
  const fallbackNames = templateNames(feelingProfile, sourceText);

  if (cpaConfigured()) {
    try {
      const m = await modelName(feelingProfile, sourceText, taskId, inputDigest, context);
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
    ? `放书桌边先散出一阵${opening}，过一会儿${later}慢慢稳住房间空气，不抢戏，也不发闷。`
    : `摆在屋里就是干干净净的${opening}，不甜不腻，放桌角耐闻。`;
}
