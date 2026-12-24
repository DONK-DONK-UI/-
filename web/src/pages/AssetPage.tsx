import { legacyFeeling } from '../lib/dimensions';
/**
 * 作品页 —— 一件气味作品的完整结果。
 *
 * 客户要求（顺序照演示站）
 * ------------------------
 *   ① 作品名称（下面写「属于你的气味作品」）
 *   ② 气味描述（诗意表达，页面重点）
 *   ③ 气味画像（描述最终作品的气味特点，陌生词可点开解释）
 *   ④ 为什么是这个气味
 *        SUNSHINE 从你的内容里读到了 / 感受的来源 / 这些感受如何成为气味
 *        可展开「查看这件作品的创作素材」
 *   ⑤ 保存与下一步（真实保存成功才显示「已保存」）
 *   ⑥ 作品档案（底部，默认折叠）
 *
 * 两个概念要分清（客户特别强调）
 * ----------------------------
 *   创作感受：从**用户内容**里读出来的东西 —— 在 ④ 里
 *   气味画像：**最终这件作品**闻起来的特点 —— 在 ③ 里
 * 所以 ③ 只放画像词，④ 只放感受标签，不来回串。
 *
 * 展示的感受一定与后台筛料用的一致：interpretation.feelings 就是
 * profile.high 的展开，服务端从模型那里拿不到改写它的机会。
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { readDemoWork } from '../lib/demo-engine';
import {
  ArrowRight, Check, CheckCircle2, ChevronDown, CircleHelp, Copy, Download,
  ImageIcon, Loader2, Lock, Package, RefreshCw, Sparkles, Ticket,
} from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { AstroPanel, AstroTeaser, useAstroBirthday } from '../components/AstroPanel';
import { buildReverseReading } from '../lib/astro-wuxing';
import { useAuth } from '../lib/auth';
import { displayCover } from '../lib/cover-style';
import { glossOf, GROUP_GLOSS } from '../lib/feeling-glossary';
import { findPresetByCertificateOrName } from '../lib/preset-scents';
import { ShowcaseControl } from '../components/ShowcaseControl';
import { cardBackground, resolveCardTheme, downloadScentShareCard } from '../lib/share-card';
import { EvidenceList, FeelingRadar, GroupBands } from '../components/v2/ScentReport';
import {
  DIM_CN, ROLE_CN, highDims, knownCount, originOf,
  type Dimension, type Evidence, type Feeling24D,
} from '../lib/dimensions';

interface FeelingGroup {
  label: string;
  high: string[];
  low: string[];
  intensity?: number;
}

interface Interpretation {
  feelings: string[];
  quote: string;
  source: string;
  translation: string;
  generatedBy: 'model' | 'template';
}

export interface Work {
  cardTone?: string;
  id: string;
  name: string;
  tagline: string;
  description: string;
  cover: string;
  certificateId: string;
  fingerprint: string;
  feelingProfile: FeelingGroup[];
  interpretation: Interpretation | null;
  sourceText: string | null;
  listingId?: string | null;
  createdAt: string;
  isOwner?: boolean;
  showcasePath?: string | null;
  /** 以下为持有者可见的真实链路数据（旧作品可能缺失） */
  feeling24D?: Feeling24D | null;
  feelingOrigins?: Record<string, string> | null;
  dimensionEvidence?: Evidence[];
  inputSources?: Array<{ sourceId: string; kind: string; name?: string }>;
  materialRoles?: Array<{ role: string; participation?: string; supportsDimensions?: string[] }>;
  structureSummary?: Record<string, number>;
  evidenceStatus?: string;
  /** 后端透出的权威香调/理论依据（绝不含底层原料名与克重）。 */
  evidence_refs?: string[];
}

type AssetTab = 'scent' | 'portrait' | 'why' | 'astro' | 'archive';

function fmtDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/**
 * 兜底清洗展示给顾客的调香师手记（对照 renwei 规则）：
 * 1. 彻底剔除 (woodiness: HIGH) / TEXT_01: 等任何英文系统维度代码；
 * 2. 拦截“表面……其实…… / 看起来……其实…… / 并非……而是……”等机械二元对比套话。
 */
function sanitizePerfumerNote(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[（(]\s*[a-z_]+\s*[:：]\s*(?:HIGH|MEDIUM|LOW|UNKNOWN)\s*[）)]/gi, '')
    .replace(/\b(?:TEXT|IMAGE|DOC|SRC)_\d+\s*[:：]\s*/g, '')
    .replace(/(?:表面上?|看起来|乍一看)(?:看起来)?(?:是|像|只是)?[^，。！？\n]{2,22}[，,]\s*(?:但?其实|内心真正|心底真正|真正)/g, '')
    .replace(/并非([^，。！？\n]{2,18})[，,]\s*而是/g, '不是$1，更偏向')
    .replace(/([，,]){2,}/g, '，')
    .replace(/([。！？])\s*[，,]+/g, '$1')
    .trim();
}

type RevealStage = 'waiting' | 'pouring' | 'settling' | 'done';

interface RevealTheme {
  base: string;
  orb1: string;
  orb2: string;
  ringColor: string;
  dropTop: string;
  dropMid: string;
  dropBot: string;
}

function getRevealTheme(scentFamily?: string, aura?: string): RevealTheme {
  if (scentFamily === '花果调' || aura === 'pink') {
    return {
      base: '#F9F3F0',
      orb1: 'rgba(232, 162, 178, 0.34)',
      orb2: 'rgba(236, 202, 148, 0.30)',
      ringColor: 'rgba(155, 76, 98, 0.34)',
      dropTop: '#F3CFA8',
      dropMid: '#9B4C62',
      dropBot: '#4E2231',
    };
  }
  if (scentFamily === '柑橘水生' || aura === 'mist') {
    return {
      base: '#F2F6F7',
      orb1: 'rgba(116, 178, 206, 0.34)',
      orb2: 'rgba(226, 202, 136, 0.26)',
      ringColor: 'rgba(35, 97, 122, 0.34)',
      dropTop: '#D4ECF5',
      dropMid: '#23617A',
      dropBot: '#123647',
    };
  }
  if (scentFamily === '琥珀焚香' || aura === 'amber' || aura === 'sunset') {
    return {
      base: '#F7F1E7',
      orb1: 'rgba(218, 164, 86, 0.36)',
      orb2: 'rgba(152, 98, 52, 0.24)',
      ringColor: 'rgba(139, 87, 36, 0.34)',
      dropTop: '#F5D692',
      dropMid: '#8B5724',
      dropBot: '#3E240E',
    };
  }
  if (scentFamily === '木质调' || aura === 'forest') {
    return {
      base: '#F3F2EC',
      orb1: 'rgba(48, 104, 76, 0.30)',
      orb2: 'rgba(206, 168, 98, 0.28)',
      ringColor: 'rgba(31, 68, 50, 0.36)',
      dropTop: '#E4C27A',
      dropMid: '#21523A',
      dropBot: '#102C1E',
    };
  }
  // 默认青瓷茶香（茶香调 / twilight）
  return {
    base: '#F4F5F0',
    orb1: 'rgba(122, 176, 148, 0.34)',
    orb2: 'rgba(216, 188, 128, 0.28)',
    ringColor: 'rgba(38, 90, 66, 0.34)',
    dropTop: '#DFC482',
    dropMid: '#2D634B',
    dropBot: '#143426',
  };
}

const REVEAL_MIST_DOTS = [
  { left: '16%', top: '24%', size: 5, delay: '0s', dur: '7.5s' },
  { left: '82%', top: '22%', size: 4, delay: '1.2s', dur: '8.4s' },
  { left: '26%', top: '74%', size: 6, delay: '0.6s', dur: '9.2s' },
  { left: '74%', top: '70%', size: 4, delay: '2.1s', dur: '7.8s' },
  { left: '52%', top: '16%', size: 3.5, delay: '1.6s', dur: '8.8s' },
  { left: '88%', top: '52%', size: 5, delay: '0.9s', dur: '9.6s' },
];

export function AssetPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { assetId } = useParams();
  const { loading: authLoading } = useAuth();
  const [work, setWork] = useState<Work | null>(null);
  const [error, setError] = useState('');
  const [covers, setCovers] = useState<string[]>([]);
  const [pickingCover, setPickingCover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AssetTab>('scent');
  const [selectedSpec, setSelectedSpec] = useState<string>('');
  const [copiedVoucher, setCopiedVoucher] = useState(false);
  const [cardSaved, setCardSaved] = useState(false);
  const [revealStage, setRevealStage] = useState<RevealStage>('done');
  const [justRevealed, setJustRevealed] = useState(false);
  const revealInitRef = useRef<string | null>(null);
  const showDetails = justRevealed && (revealStage === 'settling' || revealStage === 'done');
  const astro = useAstroBirthday();

  const isDemoWork = Boolean(assetId?.startsWith('demo_'));

  // 仅当从调香页刚刚生成新作品跳入且未播过时，进入第一阶段常驻停留（绝不自动倒计时切走）
  useEffect(() => {
    if (!assetId || !work) return;
    if (revealInitRef.current === assetId) return;
    revealInitRef.current = assetId;
    const playedKey = `sunshine_revealed_${assetId}`;
    const pendingKey = `sunshine_fresh_reveal_${assetId}`;
    let alreadyPlayed = false;
    let hasPending = false;
    try {
      alreadyPlayed = sessionStorage.getItem(playedKey) === '1';
      hasPending = sessionStorage.getItem(pendingKey) === '1';
    } catch { /* ignore */ }
    const devPreviewReveal = import.meta.env.DEV
      && new URLSearchParams(location.search).get('reveal') === '1';
    const routeFresh = Boolean((location.state as { freshReveal?: boolean } | null)?.freshReveal);
    if (devPreviewReveal || ((routeFresh || hasPending) && !alreadyPlayed)) {
      if (!devPreviewReveal) {
        try {
          sessionStorage.removeItem(pendingKey);
          sessionStorage.setItem(playedKey, '1');
        } catch { /* ignore */ }
      }
      setJustRevealed(true);
      setRevealStage('waiting');
      return;
    }
    setRevealStage('done');
  }, [assetId, work, location.state]);

  // 由水纹和遮罩自己的结束事件推进。定时器只处理浏览器取消动画的情况。
  useEffect(() => {
    if (revealStage !== 'pouring' && revealStage !== 'settling') return;
    const pouring = revealStage === 'pouring';
    const t = window.setTimeout(() => setRevealStage(pouring ? 'settling' : 'done'), pouring ? 3000 : 1400);
    return () => window.clearTimeout(t);
  }, [revealStage]);

  const handleRevealClick = () => {
    if (revealStage !== 'waiting') return;
    setRevealStage(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'done' : 'pouring');
  };

  /** 正式版随时重播入口：从头重新体验完整的「水波纹滴落揭晓仪式」。 */
  const handleReplayReveal = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setJustRevealed(true);
    setRevealStage('waiting');
  };

  // 从调香页跳过来时保留了滚动位置；作品从封面看起
  useEffect(() => { window.scrollTo(0, 0); }, [assetId]);

  useEffect(() => {
    if (!assetId) return;
    // 演示作品只在本机：不请求后端
    if (isDemoWork) {
      const w = readDemoWork(assetId);
      if (w) setWork(w); else setError('这件演示作品只保存在生成它的那台设备上。');
      return;
    }
    if (authLoading) return;
    fetch(`/api/app/assets/${encodeURIComponent(assetId)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (r.status === 401) { navigate('/app/login'); return; }
        if (!r.ok) throw new Error(d.error || '作品不存在');
        setWork(d.asset as Work);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '读取失败'));
    fetch('/api/app/config', { cache: 'no-store' })
      .then((r) => r.json()).then((d) => setCovers(d.presetCovers ?? []))
      .catch(() => setCovers([]));
  }, [assetId, authLoading, navigate, isDemoWork]);

  const changeCover = async (cover: string) => {
    if (!work) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/app/assets/${work.id}/cover`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cover }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '更换失败');
      setWork(d.asset as Work);
      setPickingCover(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '更换失败');
    } finally { setBusy(false); }
  };

  const uploadCover = (file: File) => {
    if (file.size > 600 * 1024) { setError('图片请控制在 600KB 以内'); return; }
    const reader = new FileReader();
    reader.onload = () => void changeCover(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  if (error && !work) {
    return (
      <AppShell title="作品" back>
        <div className="app-empty">
          <h2>这件作品没打开</h2>
          <p>{error}</p>
          <button type="button" className="app-btn app-btn--primary" onClick={() => navigate('/app/me')}>
            回我的作品
          </button>
        </div>
      </AppShell>
    );
  }
  if (!work) return <AppShell title="作品" back><AppLoading label="打开作品" /></AppShell>;

  const f24 = work.feeling24D && knownCount(work.feeling24D) > 0 ? work.feeling24D : null;
  const origins = work.feelingOrigins ?? null;
  const legacy = f24 ? null : legacyFeeling(work.feelingProfile);
  const userSet = f24 ? Object.keys(f24).filter((d) => ['USER_EXPLICIT', 'USER_OVERRIDE'].includes(originOf(origins, d))) : [];
  const roles = Object.entries(work.structureSummary ?? {}).filter(([, n]) => Number(n) > 0);
  const readableRefs = (work.evidence_refs ?? [])
    .filter((r) =>
      typeof r === 'string'
      && /[\u4e00-\u9fa5]/.test(r)
      && !/\b[A-Z]{2,}[-_]?\d{2,}\b/.test(r)
      && !/[a-z_]+\s*[:：]\s*(?:HIGH|MEDIUM|LOW|UNKNOWN)/i.test(r),
    );
  const keywords = (f24 ? highDims(f24).map((d) => DIM_CN[d]) : (work.feelingProfile ?? []).flatMap((g) => g.high ?? [])).slice(0, 5);
  const feelings = work.interpretation?.feelings?.length ? work.interpretation.feelings : [];
  const hasWhy = Boolean(feelings.length || work.sourceText || (work.dimensionEvidence ?? []).length || readableRefs.length);
  const hasPortrait = Boolean(f24 || (work.feelingProfile ?? []).some((g) => g.high.length || g.low.length));
  const TABS: Array<{ id: AssetTab; label: string; show: boolean }> = [
    { id: 'scent', label: '气味', show: true },
    { id: 'portrait', label: '画像', show: hasPortrait },
    { id: 'why', label: '依据', show: hasWhy },
    { id: 'astro', label: '星盘', show: true },
    { id: 'archive', label: '档案', show: true },
  ];
  const activeTab = TABS.find((t) => t.id === tab && t.show) ? tab : 'scent';
  const astroReading = astro.birthday ? buildReverseReading(astro.birthday, keywords.slice(0, 4), work.name) : null;
  const matchedPreset = findPresetByCertificateOrName(work.certificateId, work.name);
  const palette = resolveCardTheme(work);
  const revealTheme = {...getRevealTheme(matchedPreset?.scent_family, matchedPreset?.aura),
    base:palette.end, orb1:palette.start, orb2:palette.accent+'66', ringColor:palette.accent};
  const perfumerNote = sanitizePerfumerNote(
    work.description || work.interpretation?.translation || matchedPreset?.story || '',
  );
  const specEntries = matchedPreset ? Object.entries(matchedPreset.price_tiers) : [];
  const activeSpecKey = (selectedSpec && matchedPreset?.price_tiers[selectedSpec] !== undefined)
    ? selectedSpec
    : (matchedPreset?.price_tiers['30ml'] !== undefined ? '30ml' : specEntries[0]?.[0] ?? '');
  const activeSpecPrice = activeSpecKey && matchedPreset ? matchedPreset.price_tiers[activeSpecKey] : undefined;

  const handleDownloadCard = () => {
    try {
      const empathyText = perfumerNote || work.tagline || '属于此刻的专属气味记忆。';
      const astroSeal = astroReading ? astroReading.elementBadge : undefined;
      const inferredFamily = matchedPreset?.scent_family || keywords.slice(0, 3).join(' ') || undefined;
      const closingQuote = (
        work.interpretation?.translation && work.interpretation.translation !== empathyText
          ? work.interpretation.translation
          : work.interpretation?.source
      ) || undefined;
      downloadScentShareCard({
        cardTone: work.cardTone,
        name: work.name,
        certificateId: work.certificateId,
        presetId: matchedPreset?.preset_id,
        scentFamily: inferredFamily,
        themeKey: matchedPreset?.aura || inferredFamily,
        themeColor: revealTheme.dropBot,
        tagline: work.tagline,
        quote: work.interpretation?.quote || (work.sourceText ? work.sourceText.slice(0, 42) : undefined),
        empathyText,
        interpretation: closingQuote,
        notes: matchedPreset?.notes_pyramid,
        keywords,
        astroSeal,
        dateText: fmtDate(work.createdAt),
      });
      setCardSaved(true);
      window.setTimeout(() => setCardSaved(false), 2400);
    } catch {
      setError('气味名片生成失败，请重试');
    }
  };

  const handleCopyVoucher = async () => {
    if (!matchedPreset) return;
    const text = `阳光调香师取香凭证｜${matchedPreset.preset_id} ${matchedPreset.name}｜规格 ${activeSpecKey || '30ml'}（参考价 ¥${activeSpecPrice ?? ''}）｜作品号 ${work.certificateId || work.id}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVoucher(true);
      window.setTimeout(() => setCopiedVoucher(false), 2200);
    } catch {
      setCopiedVoucher(true);
      window.setTimeout(() => setCopiedVoucher(false), 2200);
    }
  };
  const openTab = (id: AssetTab) => {
    setTab(id);
    // 在长分页里往下读过、或在手机上从摘要点过来时，回到分页开头
    window.setTimeout(() => {
      const el = document.querySelector('.v4-asset__detail');
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) window.scrollTo({ top: window.scrollY + top - 84, behavior: 'smooth' });
    }, 30);
  };

  return (
    <AppShell title="作品档案" back>
      <style>{`
        @keyframes scentNoteReveal {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes actTextIn {
          from { opacity: 0; transform: translateY(14px) scale(0.985); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes orbDriftA {
          0%, 100% { transform: translate(-10%, -8%) scale(1); opacity: 0.86; }
          50% { transform: translate(8%, 6%) scale(1.12); opacity: 1; }
        }
        @keyframes orbDriftB {
          0%, 100% { transform: translate(10%, 8%) scale(1.06); opacity: 0.82; }
          50% { transform: translate(-8%, -6%) scale(0.94); opacity: 1; }
        }
        @keyframes mistFloat {
          0%, 100% { transform: translateY(0px) scale(0.9); opacity: 0.16; }
          50% { transform: translateY(-18px) scale(1.25); opacity: 0.52; }
        }
        @keyframes ctaHaloPulse {
          0% { transform: scale(0.92); opacity: 0.55; }
          70% { transform: scale(1.42); opacity: 0; }
          100% { transform: scale(1.42); opacity: 0; }
        }
        @keyframes textRippleDissolve {
          from { opacity: 1; transform: translateY(0) scale(1); }
          to { opacity: 0; transform: translateY(-14px) scale(.94); }
        }
        @keyframes surfaceRippleScan {
          0% { opacity: 0.65; transform: translate(-50%, -50%) scale(0.28); }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(2.85); }
        }
        @keyframes logoArcsFlow {
          0% { opacity: 0; transform: scale(0.94); }
          25% { opacity: 1; transform: scale(1); }
          72% { opacity: 0.9; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.03); }
        }
        /* 在屏幕坐标中移动香滴，缩放锚点保持在触水处。 */
        @keyframes logoTeardropDrip {
          0% { opacity: 0; transform: translateY(-8px) scale(.94); }
          32% { opacity: 1; transform: translateY(0) scale(1); }
          48% { opacity: 1; transform: translateY(10px) scale(.96,1.03);
            animation-timing-function: cubic-bezier(.42,0,.87,.64); }
          85% { opacity: 1; transform: translateY(var(--fall)) scale(.86,.88); }
          100% { opacity: 0; transform: translateY(var(--fall)) scale(1.35,.02); }
        }
        @keyframes impactRipple {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(.14); }
          14% { opacity: .82; transform: translate(-50%, -50%) scale(.48); }
          100% { opacity: 0; transform: translate(-50%, -50%) scale(2.3); }
        }
        .scent-note-reveal {
          animation: scentNoteReveal 600ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .reveal-stage-overlay {
          position: fixed;
          inset: 0;
          z-index: 999;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 32px 20px;
          cursor: pointer;
          transition: opacity 1050ms ease-in-out;
          will-change: opacity;
        }
        .reveal-stage-overlay.is-fading {
          opacity: 0;
          pointer-events: none;
        }
        .reveal-bg-orb {
          position: absolute;
          border-radius: 50%;
          mask-image: radial-gradient(ellipse, black, transparent 72%);
          pointer-events: none;
          will-change: transform, opacity;
        }
        .reveal-bg-orb--a {
          width: min(62vw, 520px);
          height: min(62vw, 520px);
          top: 6%;
          left: 8%;
          animation: orbDriftA 11s ease-in-out infinite;
        }
        .reveal-bg-orb--b {
          width: min(58vw, 480px);
          height: min(58vw, 480px);
          bottom: 4%;
          right: 6%;
          animation: orbDriftB 13s ease-in-out infinite;
        }
        .reveal-paper-grain {
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: 0.22;
          background-image: radial-gradient(rgba(31, 68, 50, 0.08) 0.6px, transparent 0.6px);
          background-size: 14px 14px;
        }
        .reveal-dial-svg {
          position: absolute;
          left: 50%;
          top: 50%;
          width: min(88vw, 580px);
          height: min(88vw, 580px);
          transform: translate(-50%, -50%);
          pointer-events: none;
          opacity: 0.12;
        }
        .reveal-mist-dot {
          position: absolute;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(230, 199, 131, 0.85) 0%, rgba(255, 255, 255, 0) 70%);
          pointer-events: none;
          animation-name: mistFloat;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
        .reveal-text-wrap {
          position: relative;
          z-index: 2;
          width: min(520px, 90vw);
          text-align: center;
          padding: 34px 30px 32px;
          border-radius: 22px;
          background: rgba(255, 253, 249, 0.72);

          border: 1px solid rgba(255, 255, 255, 0.88);
          box-shadow:
            0 20px 56px rgba(24, 46, 35, 0.09),
            inset 0 1px 0 rgba(255, 255, 255, 0.92);
          animation: actTextIn 760ms cubic-bezier(0.22, 1, 0.36, 1) both;
          will-change: transform, opacity;
        }
        .reveal-text-wrap.is-rippling {
          animation: textRippleDissolve 660ms cubic-bezier(0.32, 0.08, 0.24, 1) forwards;
        }
        .reveal-corner {
          position: absolute;
          width: 12px;
          height: 12px;
          border-color: rgba(168, 133, 66, 0.48);
          border-style: solid;
          pointer-events: none;
        }
        .reveal-corner--tl { top: 11px; left: 11px; border-width: 1px 0 0 1px; border-radius: 3px 0 0 0; }
        .reveal-corner--tr { top: 11px; right: 11px; border-width: 1px 1px 0 0; border-radius: 0 3px 0 0; }
        .reveal-corner--bl { bottom: 11px; left: 11px; border-width: 0 0 1px 1px; border-radius: 0 0 0 3px; }
        .reveal-corner--br { bottom: 11px; right: 11px; border-width: 0 1px 1px 0; border-radius: 0 0 3px 0; }
        .reveal-surface-ring {
          position: absolute;
          left: 50%;
          top: 50%;
          width: 150px;
          height: 150px;
          border-radius: 50%;
          border: 1.5px solid rgba(31, 68, 50, 0.28);
          box-shadow: 0 0 24px rgba(214, 180, 108, 0.22), inset 0 0 18px rgba(255, 255, 255, 0.35);
          pointer-events: none;
          animation: surfaceRippleScan 780ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
          will-change: transform, opacity;
        }
        .reveal-surface-ring--delay {
          width: 116px;
          height: 116px;
          border-color: rgba(181, 146, 76, 0.34);
          animation-delay: 140ms;
        }
        .reveal-drop-stage {
          position: absolute;
          inset: 0;
          --source: 6vh;
          --water: 82vh;
          /* 香滴底端到 SVG 顶部的距离为 (707 - 224) × 136 / 416。 */
          --tip: 158px;
          --fall: max(0px, calc(var(--water) - var(--source) - var(--tip)));
          z-index: 3;
          pointer-events: none;
        }
        @supports (height: 100dvh) {
          .reveal-drop-stage { --source: 6dvh; --water: 82dvh; }
        }
        .reveal-logo-svg {
          position: absolute;
          left: calc(50% - 68px);
          top: var(--source);
          width: 136px;
          height: 168px;
          overflow: visible;
        }
        .reveal-logo-arcs {
          transform-origin: 512px 390px;
          opacity: 0;
          animation: logoArcsFlow 1260ms cubic-bezier(0.22, 1, 0.36, 1) 120ms forwards;
          will-change: transform, opacity;
        }
        .reveal-droplet {
          transform-origin: 50% var(--tip);
          opacity: 0;
          animation: logoTeardropDrip 1400ms ease-in-out 120ms forwards;
          will-change: transform, opacity;
        }
        .reveal-impact-ring {
          position: absolute;
          left: 50%;
          top: var(--water);
          width: 92px;
          height: 30px;
          border-radius: 50%;
          border: 1.5px solid rgba(31, 68, 50, 0.44);
          opacity: 0;
          /* 与滴落动画 85% 的触水帧同步：120 + 1400 × .85 = 1310ms。 */
          animation: impactRipple 1240ms ease-out 1310ms forwards;
          will-change: transform, opacity;
        }
        .reveal-impact-ring--mid {
          width: 124px;
          height: 40px;
          border-color: rgba(181, 146, 76, 0.36);
          animation-delay: 1470ms;
        }
        .reveal-impact-ring--outer {
          width: 160px;
          height: 52px;
          border-color: rgba(31, 68, 50, 0.22);
          animation-delay: 1630ms;
        }
        .reveal-cta-pill {
          position: fixed;
          bottom: 34px;
          z-index: 3;
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding: 9px 18px 9px 14px;
          border-radius: 999px;
          background: rgba(255, 253, 249, 0.78);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(168, 133, 66, 0.32);
          box-shadow: 0 8px 24px rgba(24, 46, 35, 0.09);
          color: #1F4432;
          font-size: 12.5px;
          font-weight: 500;
          letter-spacing: 0.08em;
          user-select: none;
        }
        .reveal-cta-dot {
          position: relative;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: rgba(31, 68, 50, 0.09);
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .reveal-cta-dot::after {
          content: '';
          position: absolute;
          inset: -2px;
          border-radius: 50%;
          border: 1px solid rgba(168, 133, 66, 0.55);
          animation: ctaHaloPulse 2.2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .reveal-stage-overlay *, .reveal-stage-overlay *::after,
          .v4-asset [class*="reveal-stagger-"] { animation: none !important; }
        }
        .reveal-stagger-1 { animation: scentNoteReveal 780ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both; }
        .reveal-stagger-2 { animation: scentNoteReveal 780ms cubic-bezier(0.22, 1, 0.36, 1) 150ms both; }
        .reveal-stagger-3 { animation: scentNoteReveal 780ms cubic-bezier(0.22, 1, 0.36, 1) 250ms both; }
        .reveal-stagger-4 { animation: scentNoteReveal 820ms cubic-bezier(0.22, 1, 0.36, 1) 340ms both; }
      `}</style>

      {/* 新生成作品专属 / 重温滴香仪式：动态氛围磨砂手笺 → 水波纹晕开 → 晶莹凝滴坠落三圈微澜 → 定格展开 */}
      {revealStage !== 'done' && (
        <div
          className={`reveal-stage-overlay ${revealStage === 'settling' ? 'is-fading' : ''}`}
          style={{ backgroundColor: revealTheme.base }}
          role="dialog"
          aria-label="轻点文字，滴落这支香"
          onClick={handleRevealClick}
          onTransitionEnd={event => {
            if (event.target === event.currentTarget && event.propertyName === 'opacity' && revealStage === 'settling') setRevealStage('done');
          }}
        >
          {/* 两团随香型主题色缓慢呼吸流动的径向柔雾光晕 */}
          <span className="reveal-bg-orb reveal-bg-orb--a" style={{ background: revealTheme.orb1 }} aria-hidden="true" />
          <span className="reveal-bg-orb reveal-bg-orb--b" style={{ background: revealTheme.orb2 }} aria-hidden="true" />
          <span className="reveal-paper-grain" aria-hidden="true" />

          {/* 中央极细低透明度同心圆与调香刻度弧线 */}
          <svg className="reveal-dial-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
            <circle cx="200" cy="200" r="182" stroke="#1F4432" strokeWidth="0.9" strokeDasharray="3 6" />
            <circle cx="200" cy="200" r="144" stroke="#8B6914" strokeWidth="0.7" />
            <circle cx="200" cy="200" r="102" stroke="#1F4432" strokeWidth="0.6" strokeDasharray="2 8" />
            <path d="M56 200 A144 144 0 0 1 200 56" stroke="#8B6914" strokeWidth="1.2" />
            <path d="M344 200 A144 144 0 0 1 200 344" stroke="#1F4432" strokeWidth="1.1" />
            <line x1="200" y1="8" x2="200" y2="24" stroke="#8B6914" strokeWidth="1" />
            <line x1="200" y1="376" x2="200" y2="392" stroke="#8B6914" strokeWidth="1" />
            <line x1="8" y1="200" x2="24" y2="200" stroke="#1F4432" strokeWidth="1" />
            <line x1="376" y1="200" x2="392" y2="200" stroke="#1F4432" strokeWidth="1" />
          </svg>

          {/* 极微弱漂浮香雾光点 */}
          {REVEAL_MIST_DOTS.map((dot, idx) => (
            <span
              key={idx}
              className="reveal-mist-dot"
              aria-hidden="true"
              style={{
                left: dot.left,
                top: dot.top,
                width: dot.size,
                height: dot.size,
                animationDelay: dot.delay,
                animationDuration: dot.dur,
              }}
            />
          ))}

          {(revealStage === 'waiting' || revealStage === 'pouring') && (
            <div className={`reveal-text-wrap ${revealStage === 'pouring' ? 'is-rippling' : ''}`}>
              <span className="reveal-corner reveal-corner--tl" aria-hidden="true" />
              <span className="reveal-corner reveal-corner--tr" aria-hidden="true" />
              <span className="reveal-corner reveal-corner--bl" aria-hidden="true" />
              <span className="reveal-corner reveal-corner--br" aria-hidden="true" />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  marginBottom: 22,
                }}
              >
                <span style={{ width: 22, height: 1, background: 'rgba(168, 133, 66, 0.45)' }} />
                <span style={{ fontSize: 11.5, letterSpacing: '0.16em', color: '#8B6914', fontWeight: 600 }}>
                  SUNSHINE PERFUMER · 气味手笺
                </span>
                <span style={{ width: 22, height: 1, background: 'rgba(168, 133, 66, 0.45)' }} />
              </div>

              <p
                style={{
                  margin: 0,
                  fontFamily: '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
                  fontSize: 'clamp(17px, 2.4vw, 20.5px)',
                  lineHeight: 2.05,
                  color: '#22201C',
                  fontWeight: 500,
                  letterSpacing: '0.04em',
                }}
              >
                {perfumerNote || work.tagline || '为你选好了此刻这支室内无火香薰。'}
              </p>

              {revealStage === 'pouring' && (
                <>
                  <span className="reveal-surface-ring" style={{ borderColor: revealTheme.ringColor }} aria-hidden="true" />
                  <span className="reveal-surface-ring reveal-surface-ring--delay" aria-hidden="true" />
                </>
              )}
            </div>
          )}

          {/* 原封不动照搬官方 SUNSHINE Logo：两侧花瓣弧柔和隐去，中央香滴顺势向下滴落激起三圈微澜 */}
          {(revealStage === 'pouring' || revealStage === 'settling') && (
            <div className="reveal-drop-stage" aria-hidden="true">
              <svg className="reveal-logo-svg" viewBox="304 224 416 513" fill={revealTheme.ringColor}>
                <g className="reveal-logo-arcs">
                  <path d="M 492 256 A 142 134 0 0 0 444 518 L 451 514 A 135 126 0 0 1 499 256 Z" />
                  <path d="M 532 256 A 142 134 0 0 1 580 518 L 573 514 A 135 126 0 0 0 525 256 Z" />
                </g>
              </svg>
              <svg className="reveal-logo-svg reveal-droplet" viewBox="304 224 416 513" fill={revealTheme.ringColor}>
                <path
                  fillRule="evenodd"
                  d="M 509 264 Q 512 257 515 264
                     C 523 302 541 456 566 619
                     C 568 668 545 702 513 707
                     C 478 709 454 676 460 619
                     C 460 580 467 540 473 509
                     C 483 451 495 382 509 264 Z
                     M 512 388 C 506 425 492 500 484 579
                     C 478 630 482 672 498 691
                     C 487 678 482 648 482 611
                     C 482 553 491 484 500 430
                     C 504 412 508 397 512 388 Z
                     M 520 430 C 516 472 512 531 512 611
                     C 512 653 514 679 521 692
                     C 516 683 515 659 516 625
                     C 516 555 518 498 520 446
                     C 520 439 520 434 520 430 Z"
                />
              </svg>
              <span className="reveal-impact-ring"
                onAnimationEnd={() => setRevealStage(stage => stage === 'pouring' ? 'settling' : stage)}
                style={{ borderColor: revealTheme.ringColor }} />
              <span className="reveal-impact-ring reveal-impact-ring--mid" style={{ borderColor: revealTheme.ringColor + "b0" }} />
              <span className="reveal-impact-ring reveal-impact-ring--outer" style={{ borderColor: revealTheme.ringColor + "80" }} />
            </div>
          )}

          {revealStage === 'waiting' && (
            <div className="reveal-cta-pill">
              <span className="reveal-cta-dot" aria-hidden="true">
                <svg width="11" height="14" viewBox="0 0 11 14" fill="none">
                  <path
                    d="M5.5 1C5.5 1 10 6.6 10 9.4C10 11.9 8 13.5 5.5 13.5C3 13.5 1 11.9 1 9.4C1 6.6 5.5 1 5.5 1Z"
                    fill="#1F4432"
                  />
                </svg>
              </span>
              <span>轻点文字，滴落这支香</span>
            </div>
          )}
        </div>
      )}

      <div className="v3-reveal v4-asset" style={{ opacity: revealStage === 'waiting' || revealStage === 'pouring' ? 0 : 1, transition: showDetails ? 'opacity 940ms ease-in-out' : 'none' }}>
      {/* ── 左：已选定成品香卡片 + 柔和浮现调香师手记 + 首屏保存名片按钮 ── */}
      <div className="v4-asset__summary">
        <section style={cardBackground(work)} className={`asset-cover v4-asset__cover ${showDetails ? 'reveal-stagger-1' : ''}`}>
          <img style={{opacity:.3,mixBlendMode:"luminosity"}} src={displayCover(work.cover)} alt="" />
          <div className="asset-cover__shade" />
          <span className="asset-cover__brand" aria-hidden="true">SUNSHINE<small>DIGITAL SCENT / PERSONAL EDITION</small></span>
          <div className="work-title">
            <h1>{work.name}</h1>
            <p className="work-title__belong">
              {matchedPreset ? `${matchedPreset.preset_id} · ${matchedPreset.scent_family}` : '属于你的气味作品'} · {fmtDate(work.createdAt)}
            </p>
          </div>
        </section>
        {isDemoWork && (
          <p className="v3-demo-stamp"><Sparkles size={12} aria-hidden="true" /> 演示生成 · 本机解读，不含执行级配方</p>
        )}
        {work.tagline && <p className={`v4-asset__poem ${showDetails ? 'reveal-stagger-2' : ''}`}>{work.tagline}</p>}

        {/* 选定香后柔和浮现的唯一一段真人调香师手记（无机械分栏与英文代码） */}
        {perfumerNote && (
          <div
            className={showDetails ? 'reveal-stagger-2' : 'scent-note-reveal'}
            style={{
              marginTop: 12,
              marginBottom: 14,
              padding: '15px 16px',
              borderRadius: 14,
              background: 'linear-gradient(180deg, #FCFBF8 0%, #F6F1E7 100%)',
              border: '1px solid rgba(31, 68, 50, 0.12)',
              color: '#2B2823',
              fontSize: 14,
              lineHeight: 1.85,
              letterSpacing: '0.01em',
            }}
          >
            {perfumerNote}
          </div>
        )}

        {/* 第一眼可见的深林绿/暖金线框「保存我的气味名片」按钮，紧跟浮现手记正下方 */}
        <button
          type="button"
          onClick={handleDownloadCard}
          className={showDetails ? 'reveal-stagger-3' : 'scent-note-reveal'}
          style={{
            width: '100%',
            padding: '12px 16px',
            marginBottom: 12,
            borderRadius: 12,
            border: '1.5px solid #C8A45D',
            background: 'linear-gradient(135deg, #183A2B 0%, #24523D 100%)',
            color: '#FAF6EC',
            fontSize: 14.5,
            fontWeight: 600,
            letterSpacing: '0.04em',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            cursor: 'pointer',
            boxShadow: '0 8px 20px rgba(24, 58, 43, 0.16)',
          }}
        >
          {cardSaved ? <Check size={16} color="#E6C783" /> : <Download size={16} color="#E6C783" />}
          <span>{cardSaved ? '已保存气味手账名片 PNG' : '保存我的气味名片'}</span>
        </button>

        {keywords.length > 0 && (
          <ul className={`v4-asset__keys ${showDetails ? 'reveal-stagger-4' : ''}`} aria-label="这支香最突出的感觉">
            {keywords.map((k) => <li key={k}>{k}</li>)}
          </ul>
        )}
        <div className={`v4-asset__actions ${showDetails ? 'reveal-stagger-4' : ''}`}>
          <button
            type="button"
            className="app-btn app-btn--ghost"
            onClick={handleReplayReveal}
            style={{
              borderRadius: 999,
              borderColor: 'rgba(168, 133, 66, 0.36)',
              color: '#1F4432',
            }}
          >
            <svg width="11" height="14" viewBox="0 0 11 14" fill="none" aria-hidden="true">
              <path
                d="M5.5 1C5.5 1 10 6.6 10 9.4C10 11.9 8 13.5 5.5 13.5C3 13.5 1 11.9 1 9.4C1 6.6 5.5 1 5.5 1Z"
                fill="#1F4432"
              />
            </svg>
            重温滴香仪式
          </button>
          <button type="button" className="app-btn app-btn--ghost" onClick={() => navigate('/app/me')}>
            我的作品 <ArrowRight size={15} />
          </button>
          {work.sourceText && (
            <button
              type="button"
              className="app-btn app-btn--ghost"
              onClick={() => navigate('/app/make', {
                state: { marketInspiration: { text: work.sourceText ?? '', title: `${work.name}的素材` } },
              })}
            >
              <RefreshCw size={14} /> 再调一支
            </button>
          )}
        </div>
        {work.isOwner && !isDemoWork && <ShowcaseControl key={work.id} id={work.id} initialPath={work.showcasePath ?? null} />}
        {/* 星盘与五行：独立的一张入口卡，点开去「星盘」分页 */}
        <AstroTeaser reading={astroReading} onOpen={() => openTab('astro')} />
        {/* 「已保存」只在真的拿到了作品数据时显示：能渲染到这里说明作品确实存在 */}
        <p className="work-next__saved v4-asset__saved">
          <CheckCircle2 size={14} /> {isDemoWork ? '已保存在这台设备（演示）' : '已保存到「我的作品」'}
        </p>
      </div>

      {/* ── 右：细节分页，一次只看一块 ── */}
      <div className="v4-asset__detail">
        <div className="v4-tabs" role="tablist" aria-label="作品细节">
          {TABS.filter((t) => t.show).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`asset-tab-${t.id}`}
              aria-selected={activeTab === t.id}
              aria-controls={`asset-panel-${t.id}`}
              className={`v4-tab ${activeTab === t.id ? 'is-on' : ''}`}
              onClick={() => openTab(t.id)}
            >{t.label}</button>
          ))}
        </div>

        <div key={activeTab} className={`v4-panel ${activeTab === 'astro' ? 'v4-panel--bare' : ''}`} role="tabpanel" id={`asset-panel-${activeTab}`} aria-labelledby={`asset-tab-${activeTab}`}>
          {activeTab === 'scent' && (
            <>
              {matchedPreset && (
                <section
                  style={{
                    background: '#FAF8F4',
                    border: '1px solid rgba(31, 68, 50, 0.10)',
                    borderRadius: 14,
                    padding: '14px 16px',
                    marginBottom: 16,
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#1F4432', letterSpacing: '0.04em' }}>
                    三阶香调层次
                  </div>
                  <div style={{ fontSize: 13.5, color: '#3B3730', lineHeight: 1.65 }}>
                    <div><strong style={{ color: '#8B6914' }}>前调</strong>　{matchedPreset.notes_pyramid.top}</div>
                    <div><strong style={{ color: '#1F4432' }}>中调</strong>　{matchedPreset.notes_pyramid.heart}</div>
                    <div><strong style={{ color: '#3E3A34' }}>后调</strong>　{matchedPreset.notes_pyramid.base}</div>
                  </div>
                </section>
              )}

              {roles.length > 0 && (
                <>
                  <h3 className="v4-panel__sub">气味结构</h3>
                  <div className="ss-roles v4-roles">
                    {roles.map(([role, n]) => {
                      const info = ROLE_CN[role] ?? { label: '其他', hint: '辅助整体平衡' };
                      const dims = [...new Set((work.materialRoles ?? [])
                        .filter((m) => m.role === role)
                        .flatMap((m) => m.supportsDimensions ?? [])
                        .map((d) => DIM_CN[d as Dimension])
                        .filter(Boolean))].slice(0, 3);
                      return (
                        <div key={role} className="ss-role">
                          <span className="ss-role__name">{info.label}</span>
                          <span className="ss-role__hint">
                            {dims.length > 0 ? dims.join('、') : info.hint}
                          </span>
                          <span className="ss-role__count">{n}<small>种</small></span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="v4-panel__note"><Lock size={12} aria-hidden="true" /> 具体原料与比例由 SUNSHINE 封存，这里只说每一层在做什么。</p>
                </>
              )}
              {!matchedPreset && !roles.length && <p className="v4-panel__note">具体气味手记已在左侧卡片呈现。</p>}
            </>
          )}

          {activeTab === 'portrait' && (
            f24 ? (
              <>
                <p className="v4-panel__note">说的是这件作品闻起来的特点，不是你的性格。</p>
                <FeelingRadar feeling={f24} />
                {userSet.length > 0 && (
                  <p className="ss-stat">其中 {userSet.map((d) => DIM_CN[d as Dimension]).join('、')} 来自你的设定或修正</p>
                )}
                <details className="v4-more">
                  <summary>看全部 24 个方向 <span>{knownCount(f24)} / 24 已读到</span><ChevronDown size={14} /></summary>
                  <GroupBands feeling={f24} origins={origins} compact />
                </details>
              </>
            ) : (
              <>
                {legacy && <FeelingRadar feeling={legacy} />}
                <Portrait groups={work.feelingProfile} />
              </>
            )
          )}

          {activeTab === 'why' && (
            <WhyThis
              interpretation={work.interpretation}
              sourceText={work.sourceText}
              groups={work.feelingProfile}
              evidence={work.dimensionEvidence ?? []}
              sources={work.inputSources}
              refs={readableRefs}
            />
          )}

          {activeTab === 'astro' && (
            <AstroPanel scentName={work.name} scentSignals={keywords.slice(0, 4)} astro={astro} />
          )}

          {activeTab === 'archive' && (
            <>
              <div className="ss-lock">
                <Lock size={18} aria-hidden="true" />
                <div>
                  <strong>执行级配方已封存</strong>
                  <p>原料、比例与工艺不在 App 内展示，也不会随作品转让公开。需要实体制作时，由调香师按这份档案执行。</p>
                </div>
              </div>
              <dl className="ss-kv">
                <dt>作品编号</dt><dd className="font-mono">{work.certificateId || '—'}</dd>
                <dt>创作日期</dt><dd>{fmtDate(work.createdAt)}</dd>
                <dt>作品形态</dt><dd>数字气味作品</dd>
                <dt>实体制作</dt><dd>规划中</dd>
                <dt>作品指纹</dt><dd className="font-mono v4-break">{work.fingerprint || '—'}</dd>
              </dl>
              <p className="v4-panel__note">作品指纹用于记录识别，不作为版权或所有权证明。</p>
              <button type="button" className="app-btn app-btn--ghost app-btn--block work-next__soon" disabled>
                <Package size={15} /> 实体制作 · 规划中
              </button>
              {work.isOwner && (
                <section className="work-owner">
                  <button
                    type="button"
                    className="app-btn app-btn--ghost app-btn--block"
                    onClick={() => setPickingCover((v) => !v)}
                  >
                    <ImageIcon size={15} /> 更换封面
                  </button>
                  {pickingCover && (
                    <div className="cover-picker">
                      <div className="cover-picker__grid">
                        {covers.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={work.cover === c ? 'is-active' : ''}
                            onClick={() => void changeCover(c)}
                            disabled={busy}
                          >
                            <img src={displayCover(c)} alt="" />
                          </button>
                        ))}
                      </div>
                      <label className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 10 }}>
                        <input
                          type="file" accept="image/*" style={{ display: 'none' }}
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCover(f); }}
                        />
                        {busy ? <Loader2 size={15} className="spin" /> : <ImageIcon size={15} />} 自己上传
                      </label>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {error && <p className="app-error">{error}</p>}

        {/* V1.1 底部成品香规格参考与摊位取香凭证（不泄露底层原料克重） */}
        {matchedPreset && (
          <section
            style={{
              marginTop: 18,
              background: '#FFFFFF',
              border: '1px solid rgba(31, 68, 50, 0.14)',
              borderRadius: 18,
              padding: '18px 18px 16px',
              boxShadow: '0 8px 24px rgba(24, 38, 30, 0.05)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1F4432', fontWeight: 700, fontSize: 14 }}>
                <Ticket size={16} /> 成品香规格与摊位取香凭证
              </div>
              <span style={{ fontSize: 12, color: '#8B6914', fontWeight: 600 }}>
                对应成品：{matchedPreset.preset_id} · {matchedPreset.name}
              </span>
            </div>

            {/* 并排可点选规格价格卡 */}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${specEntries.length || 3}, minmax(0, 1fr))`, gap: 10, marginBottom: 14 }}>
              {specEntries.map(([sizeKey, priceVal]) => {
                const isSelected = sizeKey === activeSpecKey;
                const labelMap: Record<string, string> = {
                  '10ml': '10ml 试香装',
                  '30ml': '30ml 主力瓶',
                  '50ml': '50ml 礼盒装',
                  '50ml礼盒': '50ml 典藏礼盒',
                };
                return (
                  <button
                    key={sizeKey}
                    type="button"
                    onClick={() => setSelectedSpec(sizeKey)}
                    style={{
                      padding: '10px 8px',
                      borderRadius: 12,
                      border: isSelected ? '1.5px solid #1F4432' : '1px solid rgba(31, 68, 50, 0.14)',
                      background: isSelected ? 'rgba(31, 68, 50, 0.06)' : '#FAF8F4',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 150ms ease',
                    }}
                  >
                    <div style={{ fontSize: 12, color: '#3E3A34', fontWeight: 600 }}>
                      {labelMap[sizeKey] || sizeKey}
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#9E731A', marginTop: 4 }}>
                      ¥{priceVal}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 摊位取香凭证条 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                background: 'linear-gradient(135deg, #173728 0%, #23503B 100%)',
                color: '#FAF7F0',
                borderRadius: 14,
                padding: '12px 14px',
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: '#E6C783', letterSpacing: '0.06em' }}>
                  STALL PICKUP VOUCHER · 线下摊位 / 企微核对编号
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3 }}>
                  {matchedPreset.preset_id} · {matchedPreset.name}（{activeSpecKey} · ¥{activeSpecPrice}）
                </div>
                <div style={{ fontSize: 11.5, opacity: 0.78, marginTop: 2 }}>
                  到摊位出示此编号或截图，调香师直接按编号为你现调装瓶。
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyVoucher()}
                style={{
                  border: '1px solid rgba(230, 199, 131, 0.5)',
                  background: 'rgba(255, 255, 255, 0.12)',
                  color: '#FAF7F0',
                  borderRadius: 10,
                  padding: '8px 12px',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {copiedVoucher ? <Check size={14} /> : <Copy size={14} />}
                {copiedVoucher ? '已复制编号' : '复制取香编号'}
              </button>
            </div>
          </section>
        )}
      </div>
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// ③ 气味画像
// ---------------------------------------------------------------------------

function Portrait({ groups }: { groups: FeelingGroup[] }) {
  /** 点开哪一个词的解释。 */
  const [open, setOpen] = useState<string | null>(null);
  /** 整块说明。 */
  const [howOpen, setHowOpen] = useState(false);

  // 画像 = 这件作品最终的气味特点，所以只取 high；low 是「收得很轻」，
  // 混进来看不出轻重，改在下面单独一行说明。
  const quality = groups.flatMap((g) => g.high);
  const subdued = groups.flatMap((g) => g.low);

  if (!quality.length && !subdued.length) return null;

  return (
    <section className="work-block">
      <h2 className="work-block__title">气味画像</h2>

      {quality.length > 0 && (
        <div className="portrait">
          {quality.map((w) => (
            <button
              key={w}
              type="button"
              className={`portrait__item ${open === w ? 'is-open' : ''}`}
              onClick={() => setOpen(open === w ? null : w)}
              aria-expanded={open === w}
            >
              <strong>{w}</strong>
              <span>{open === w ? glossOf(w) : '点开看解释'}</span>
            </button>
          ))}
        </div>
      )}

      {subdued.length > 0 && (
        <p className="portrait__subdued">
          这几个方向收得很轻：<em>{subdued.join('、')}</em>
        </p>
      )}

      <button
        type="button"
        className="work-explain"
        onClick={() => setHowOpen((v) => !v)}
        aria-expanded={howOpen}
      >
        <CircleHelp size={14} /> 气味画像怎么看？
      </button>
      {howOpen && (
        <p className="work-explain__text">
          这一块说的是<strong>这件作品闻起来</strong>的特点，不是你的性格，也不是你写的内容。
          {groups.length > 0 && (
            <>
              {' '}它按 {groups.map((g) => g.label).join('、')}几个方向来看，
              {groups.map((g) => `${g.label}看的是${GROUP_GLOSS[g.label] ?? '相关的气味特点'}`).join('；')}。
            </>
          )}
          {' '}越靠前越突出；只出现一个词的方向，说明那一项不是它的重点。
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// ④ 为什么是这个气味
// ---------------------------------------------------------------------------

function WhyThis({
  interpretation, sourceText, groups, evidence, sources, refs,
}: {
  interpretation: Interpretation | null;
  sourceText: string | null;
  groups: FeelingGroup[];
  evidence: Evidence[];
  sources?: Array<{ sourceId: string; kind: string; name?: string }>;
  refs: string[];
}) {
  const [materialOpen, setMaterialOpen] = useState(false);

  // 服务端没给出解读时，用画像里的 high 顶上 —— 保证这一块不空着，
  // 而且用的还是同一份「筛料时真正用到的结果」。
  const feelings = interpretation?.feelings?.length
    ? interpretation.feelings
    : groups.flatMap((g) => g.high);

  // 没有任何依据时不硬编内容，直接不显示这一块
  if (!feelings.length && !sourceText && !evidence.length && !refs.length) return null;

  return (
    <div id="why">

      <p className="why__label">SUNSHINE 从你的内容里读到了</p>
      <ul className="why__tags" aria-label="从你的创作素材里解读出的感受">
        {feelings.map((f) => <li key={f}>{f}</li>)}
      </ul>

      {interpretation?.quote && (
        <blockquote className="why__quote">“{interpretation.quote}”</blockquote>
      )}
      {interpretation?.source && (
        <p className="why__reason">{sanitizePerfumerNote(interpretation.source)}</p>
      )}

      {interpretation?.translation && (
        <div className="why__translation">
          <h3>摆放与使用建议</h3>
          <p>{sanitizePerfumerNote(interpretation.translation)}</p>
        </div>
      )}

      {sourceText && (
        <>
          <button
            type="button"
            className="work-explain"
            onClick={() => setMaterialOpen((v) => !v)}
            aria-expanded={materialOpen}
          >
            <ChevronDown size={14} className={materialOpen ? 'is-open' : ''} />
            查看这件作品的创作素材
          </button>
          {materialOpen && (
            <blockquote className="why__material">{sourceText}</blockquote>
          )}
        </>
      )}

      {evidence.length > 0 && (
        <>
          <h3 className="ss-sub">每个感觉的依据</h3>
          <EvidenceList evidence={evidence} sources={sources} limit={3} />
        </>
      )}

      {/* 只展示人能读懂的中文依据；形如 KB-012、SRC_03 的内部编号一律不出现 */}
      {refs.length > 0 && (
        <>
          <h3 className="ss-sub">香调映射依据</h3>
          <ul className="ss-evidence-refs">
            {refs.map((ref, idx) => <li key={idx}>{ref}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

export { fmtDate };
