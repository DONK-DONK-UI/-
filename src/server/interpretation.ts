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

async function modelInterpretation(
  feelings: string[],
  sourceText: string,
  taskId?: string,
  inputDigest?: string,
): Promise<ModelResult> {
  const prompt = `你在帮一位调香师向客户解释「为什么最后是这个气味」。

【已经确定的事，不许改动，也不许新增】
客户的内容被读出了这些感受：${feelings.join("、")}
这是最终配方真正瞄准的目标，你必须原样使用这些词，不要换词、不要加词。

【客户的原始内容】
${sourceText || "（客户只上传了图片，没有写文字）"}

【要你写三段话，全部基于上面这份原始内容】

1. "quote"：从客户原文里摘一句最能说明问题的话做引文。
   - 必须是原文里连续出现过的字句，一个字都不要改
   - 15–40 字；原文太短就直接给原文
   - 不要加书名号或引号

2. "source"：一句 30–60 字的话，说明这些感受是从原文的哪些**具体内容**读出来的。
   - 要指着原文里的具体东西说（比如「雨后的树荫」「没有急着说话的片刻」）
   - 只能解释上面那批感受，不要引入新的感受词
   - 不要用「精准判断」「深度分析」这类说法
   - 平实一点，像人说话

3. "translation"：一句 30–60 字的话，说明这些感受怎么变成了气味表达。
   - 说清楚哪几个感受被用来立主体、哪几个用来做过渡和收尾
   - 不要出现原料名、比例、成分、代码
   - 不要用「交织」「氤氲」「赋予」这类词

只输出 JSON：
{"quote":"...","source":"...","translation":"..."}`;

  /*
    不显式指定 maxTokens —— 理由同 naming.ts：
    推理模型会把 reasoning_content 也算进 max_tokens，
    写死的小预算会让正文变空，然后静默退回模板。
  */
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
): Promise<Interpretation> {
  const feelings = deriveFeelings(profile);
  const fallbackQuote = pickQuote(sourceText);
  const text = String(sourceText ?? "").trim();

  const fallback: Interpretation = {
    feelings,
    quote: fallbackQuote,
    source: templateSource(feelings, fallbackQuote),
    translation: templateTranslation(feelings, materialCount),
    generatedBy: "template",
  };
  // 使用同一次 Data→Feeling 调用得到的来源记录，避免二次模型另编一个解释。
  const observations = groundedEvidence
    .filter((e) => typeof e.observation === "string" && typeof e.sourceId === "string")
    .slice(0, 4).map((e) => `${e.sourceId}：${String(e.observation).slice(0, 70)}`);
  if (observations.length) {
    return { ...fallback, source: `感觉依据：${observations.join("；")}`, generatedBy: "template" };
  }

  // 严格单次解译：没有可验证来源时不再启动第二个语言模型重写理由。
  // 这样不会出现第二个模型凭空替客户补出不存在的细节。
  return {
    ...fallback,
    source: feelings.length
      ? "本次已形成感觉画像，但缺少足够的逐条可核对来源；暂不对具体照片或文字作确定性归因。"
      : "本次输入没有足够可靠的感觉证据。",
  };
}
