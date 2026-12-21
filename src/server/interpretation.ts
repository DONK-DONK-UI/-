/**
 * 作品解读 —— 「为什么是这个气味」的三段话。
 *
 * 客户要求（原文）
 * ----------------
 *   ④ 为什么是这个气味
 *      - 「SUNSHINE 从你的内容里读到了」：展示实际解读出的感受标签。
 *      - 感受的来源：结合用户真实提供的内容，简短解释为什么读到这些感受。
 *      - 「这些感受，如何成为气味」：说明它们怎样进入最终气味表达。
 *   展示的感受必须与后台筛选原料时使用的结果一致；
 *   解释必须对应本次创作，不能另编一套。
 *
 * 怎么保证「一致」
 * ----------------
 * feelings **不调用模型**，直接从 feelingProfile 的 high 值里取。
 * 那批 high 值就是 pipeline 做原料筛选时的目标维度（见 pipeline/run.py
 * 的 _FEELING_GROUPS / _CN），所以展示出来的感受天然等于筛料用的结果，
 * 不存在模型另编一套的可能。
 *
 * 模型只负责「为什么读到」和「怎么进入气味」这两段**解释文字**，
 * 而它的输入被限制成：用户的真实原文 + 上面那份固定感受表。
 * 模型不可用时走本地模板 —— 模板同样只用真实数据，不会凭空造感受。
 */
import { cpaCall, cpaConfigured } from "./cpa.js";

export interface Interpretation {
  /** 从内容里读到的感受 —— 与后台筛料用的是同一份结果。 */
  feelings: string[];
  /** 用户原话里最能说明问题的一段，作引文用。 */
  quote: string;
  /** 这些感受从哪里读出来的。 */
  source: string;
  /** 这些感受如何成为气味。 */
  translation: string;
  generatedBy: "model" | "template";
}

/** 一次创作里最多展示几个感受标签 —— 多了就变成堆料。 */
const MAX_FEELINGS = 6;

/** 引文最长多少字，超过就截断加省略号。 */
const QUOTE_MAX = 42;

/** 我们拼进去的行：线索与附件，不算用户写的话。 */
const SKIP_LINE = /^(时间|地点|天气|心情|场合|季节|穿搭|生日|生辰八字|MBTI|星座|幸运色|当前场合|环境背景|附件)[：:]/;

type Profile = Array<{ label: string; high: string[]; low: string[]; intensity?: number }>;

/**
 * 取感受标签。
 *
 * 顺序按 feelingProfile 的分组顺序（清透感 → 情绪感），组内按 pipeline
 * 给的顺序，所以同一段输入每次得到的标签顺序一致 —— 重新打开作品时
 * 展示内容不会变。
 */
export function deriveFeelings(profile: Profile | undefined): string[] {
  if (!Array.isArray(profile)) return [];
  const out: string[] = [];
  for (const g of profile) {
    for (const w of g.high ?? []) {
      const word = String(w).trim();
      if (word && !out.includes(word)) out.push(word);
      if (out.length >= MAX_FEELINGS) return out;
    }
  }
  return out;
}

/**
 * 用户自己写的那部分内容（去掉我们拼进去的线索行与附件行）。
 */
export function ownText(sourceText: string): string {
  return String(sourceText ?? "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s && !SKIP_LINE.test(s))
    .join("\n")
    .trim();
}

/**
 * 从用户原文里挑一句当引文。
 *
 * 优先取含标点断句的第一段；没有标点就整段截断。
 * 只做截断，不改写 —— 引文必须是用户真写过的话。
 *
 * 要跳过线索行与附件行：这两类是我们自己拼进 text 的（「心情：松弛」
 * 「附件：a.jpg」），拿它们当引文会让人以为是用户写的话。
 */
export function pickQuote(sourceText: string): string {
  const text = ownText(sourceText).replace(/\s+/g, " ").trim();
  /*
    一行自己的话都没有（用户只点了线索、或只传了图片）时返回空串。

    以前这里会回退到原文，于是「天气：大雨」就变成了引文 ——
    那是我们自己拼的行，不是用户说的话，拿来当证据是错的。
    空引文交由调用方处理：文案改成「这次你提供的图片与线索里……」。
  */
  if (!text) return "";
  const head = text.split(/[。！？；]/).map((s) => s.trim()).filter(Boolean)[0] ?? text;
  const chosen = head.length >= 8 ? head : text;
  return chosen.length > QUOTE_MAX ? `${chosen.slice(0, QUOTE_MAX)}……` : chosen;
}

// ---------------------------------------------------------------------------
// 本地模板
// ---------------------------------------------------------------------------

function templateSource(feelings: string[], quote: string): string {
  const list = feelings.join("、");
  if (quote) {
    return `你写下的「${quote}」，SUNSHINE 从中读到了${list}。`;
  }
  return `这次你提供的图片与线索里，SUNSHINE 读到了${list}。`;
}

/**
 * 「这些感受，如何成为气味」的模板版。
 *
 * 只用真实存在的目标维度说话：这些词本来就是配方求解时的目标，
 * 所以「先立住 A、再让 B 展开」描述的是真实发生的取向，不是编的。
 */
function templateTranslation(feelings: string[], _materialCount: number): string {
  if (!feelings.length) return "";
  // 不拿 HIGH 标签排列顺序冒充真实开场/收尾或比例决策。
  return "这些感觉作为香配方的匹配目标，经过原料证据筛选、结构分配及数值求解。具体原料作用和比例以封存的香配方记录为准。";
}

// ---------------------------------------------------------------------------
// 模型版
// ---------------------------------------------------------------------------

interface ModelResult {
  quote?: string;
  source?: string;
  translation?: string;
}

export interface InterpretationContext {
  presetName?: string;
  notesPyramid?: { top?: string; heart?: string; base?: string };
  previousWorkHint?: string;
  observations?: string[];
}

async function modelInterpretation(
  feelings: string[],
  sourceText: string,
  taskId?: string,
  inputDigest?: string,
  context?: InterpretationContext,
): Promise<ModelResult> {
  const obsBlock = context?.observations?.length
    ? `\n【客观线索】\n${context.observations.map((o) => `- ${o}`).join("\n")}\n`
    : "";
  const presetLabel = context?.presetName ? `《${context.presetName}》` : "";
  const notesBlock = context?.notesPyramid
    ? `\n【选中的室内无火香薰${presetLabel}气味元素（严禁按“前调/中调/后调”背说明书）】\n${[context.notesPyramid.top, context.notesPyramid.heart, context.notesPyramid.base].filter(Boolean).join("、")}\n`
    : "";
  const historyBlock = context?.previousWorkHint
    ? `\n【用户主动提到的上一支香】\n${context.previousWorkHint}\n`
    : "";

  const feelingsText = feelings.length ? feelings.join("、") : "自然、耐闻";
  const prompt = `你是西安本地无火香薰工作室的主理人，现在只负责写一句极简、接地气的【实际摆放与使用建议】（绝不再做心理分析，绝不重复主手记里说过的气味描写）。

【气味方向】${feelingsText}
【用户场景】${sourceText || "（用户仅上传了图片）"}${notesBlock}
请用 JSON 输出三项：

1. "quote"：从用户原文里原样摘一句（10–30 字，一字不改；没写文字则为空串 ""）。

2. "source"（10–22 字极简场景锚点）：只用一句大白话点出摆放场景（如“适合西安阴雨天的书桌或宿舍”或“适合冬天暖气足的卧室”），绝不做心理分析。

3. "translation"（核心：25–40 字实际摆放/使用建议）：
   - 给出一句真正有用的室内无火香薰摆放与藤条用量建议（例如放书桌哪一侧、插几根扩香棒、离床头多远、开窗通风时怎么用）；
   - 严禁再讲心境分析，严禁复述香型介绍；
   - 严禁出现：“最忌讳”“最怕甜得发腻”“不抢戏”“空气是透亮的”“恰到好处”“仿佛”“宛如”“一丝”“一抹”“交织”“治愈”“温柔地”“陪你”“贴着皮肤”“手腕”“喷在”；
   - 严禁冒号、破折号、双引号、排比及鸡汤收尾。

【参考示范（严格 25–40 字）】
- 学习放书桌左手边离电脑稍远，先插 3 根扩香棒就够，比浓香耐闻。
- 冬天暖气房挥发快，插 2 到 3 根藤条放窗边，半夜闻着清净不上头。
- 晚上放床头柜别离枕头太近，睡前散开一点木头暖意刚好。

只输出 JSON：
{"quote":"...","source":"...","translation":"..."}`;

  const raw = await cpaCall(prompt, { taskId, operation: 'description', inputDigest });
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("MODEL_NO_JSON");
  const parsed = JSON.parse(match[0]) as Record<string, unknown>;
  return {
    quote: typeof parsed.quote === "string" ? parsed.quote.trim() : undefined,
    source: typeof parsed.source === "string" ? parsed.source.trim() : undefined,
    translation: typeof parsed.translation === "string" ? parsed.translation.trim() : undefined,
  };
}

/**
 * 模型给的引文必须在原文里真的出现过。
 *
 * 不校验的话，模型很容易把原文「润色」一遍 —— 那就成了伪造客户的话，
 * 而这一段恰恰是拿来当证据用的。校验不过就退回本地截取的原文片段。
 */
function quoteIsGrounded(quote: string, sourceText: string): boolean {
  if (!quote) return false;
  const q = quote.replace(/[「」“”"'…\s]/g, "");
  const src = String(sourceText ?? "").replace(/\s+/g, "");
  if (!q || !src) return false;
  if (src.includes(q)) return true;
  // 模型偶尔会截半句再接省略号 —— 取前 10 个字核对
  return q.length >= 10 && src.includes(q.slice(0, 10));
}

// ---------------------------------------------------------------------------
// 对外
// ---------------------------------------------------------------------------

/**
 * 从磁盘还原解读字段。
 *
 * orders.ts / assets.ts 都要用 —— 缺了它，服务重启后老作品会丢掉
 * 「为什么是这个气味」整块内容（normalize 只搬它认识的字段）。
 */
export function normalizeInterpretation(value: unknown): Interpretation | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const feelings = Array.isArray(raw.feelings)
    ? raw.feelings.map((x) => String(x).trim()).filter(Boolean).slice(0, MAX_FEELINGS)
    : [];
  const text = (v: unknown, max: number) =>
    (typeof v === "string" ? v.trim().slice(0, max) : "");
  const source = text(raw.source, 400);
  const translation = text(raw.translation, 400);
  if (!feelings.length && !source && !translation) return undefined;
  return {
    feelings,
    quote: text(raw.quote, 200),
    source,
    translation,
    generatedBy: raw.generatedBy === "model" ? "model" : "template",
  };
}

/**
 * 组装解读。
 *
 * 模型不可用时（网络、超时、格式错）全程走模板，流程不中断。
 * 无论走哪条路，feelings 都一样 —— 它从来不是模型给的。
 */
export async function buildInterpretation(
  profile: Profile | undefined,
  sourceText: string,
  materialCount: number,
  groundedEvidence: Array<{ dimension?: string; sourceId?: string; observation?: string }> = [],
  options?: {
    taskId?: string;
    inputDigest?: string;
    presetName?: string;
    notesPyramid?: { top?: string; heart?: string; base?: string };
    previousWorkHint?: string;
  },
): Promise<Interpretation> {
  const feelings = deriveFeelings(profile);
  const fallbackQuote = pickQuote(sourceText);
  const text = String(sourceText ?? "").trim();

  const observations = groundedEvidence
    .filter((e) => typeof e.observation === "string")
    .slice(0, 4)
    .map((e) => String(e.observation).replace(/\b(?:TEXT|IMAGE|DOC|SRC)_\d+\s*[:：]\s*/g, "").slice(0, 70))
    .filter(Boolean);

  const fallback: Interpretation = {
    feelings,
    quote: fallbackQuote,
    source: observations.length
      ? `从你留下的细节里读到：${observations.join("；")}`
      : templateSource(feelings, fallbackQuote),
    translation: options?.notesPyramid
      ? `前调以${options.notesPyramid.top || "清透开场"}拉开呼吸，中后调落回${options.notesPyramid.base || "温润收尾"}，贴合你此刻的心境。`
      : templateTranslation(feelings, materialCount),
    generatedBy: "template",
  };

  if (cpaConfigured() && (text || observations.length)) {
    try {
      const m = await modelInterpretation(feelings, text, options?.taskId, options?.inputDigest, {
        presetName: options?.presetName,
        notesPyramid: options?.notesPyramid,
        previousWorkHint: options?.previousWorkHint,
        observations,
      });
      if (m.source && m.translation) {
        const safeQuote = m.quote && quoteIsGrounded(m.quote, text) ? m.quote : fallbackQuote;
        return {
          feelings,
          quote: safeQuote,
          source: m.source.slice(0, 400),
          translation: m.translation.slice(0, 400),
          generatedBy: "model",
        };
      }
    } catch {
      /* 模型抖动时平滑回退到 grounded fallback */
    }
  }

  return fallback;
}
