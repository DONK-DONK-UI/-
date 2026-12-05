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
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { readDemoWork } from '../lib/demo-engine';
import {
  ArrowRight, CheckCircle2, ChevronDown, CircleHelp,
  ImageIcon, Loader2, Lock, Package, RefreshCw, Sparkles,
} from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { AstroPanel, AstroTeaser, useAstroBirthday } from '../components/AstroPanel';
import { buildReverseReading } from '../lib/astro-wuxing';
import { useAuth } from '../lib/auth';
import { displayCover } from '../lib/cover-style';
import { glossOf, GROUP_GLOSS } from '../lib/feeling-glossary';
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

export function AssetPage() {
  const navigate = useNavigate();
  const { assetId } = useParams();
  const { loading: authLoading } = useAuth();
  const [work, setWork] = useState<Work | null>(null);
  const [error, setError] = useState('');
  const [covers, setCovers] = useState<string[]>([]);
  const [pickingCover, setPickingCover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AssetTab>('scent');
  const astro = useAstroBirthday();

  const isDemoWork = Boolean(assetId?.startsWith('demo_'));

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
  const userSet = f24 ? Object.keys(f24).filter((d) => ['USER_EXPLICIT', 'USER_OVERRIDE'].includes(originOf(origins, d))) : [];
  const roles = Object.entries(work.structureSummary ?? {}).filter(([, n]) => Number(n) > 0);
  const readableRefs = (work.evidence_refs ?? [])
    .filter((r) => typeof r === 'string' && /[\u4e00-\u9fa5]/.test(r) && !/\b[A-Z]{2,}[-_]?\d{2,}\b/.test(r));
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
      <div className="v3-reveal v4-asset">
      {/* ── 左：一眼看完的摘要（桌面端吸顶） ── */}
      <div className="v4-asset__summary">
        <section className="asset-cover v4-asset__cover">
          <img src={displayCover(work.cover)} alt="" />
          <div className="asset-cover__shade" />
          <span className="asset-cover__brand" aria-hidden="true">SUNSHINE<small>DIGITAL SCENT / PERSONAL EDITION</small></span>
          <div className="work-title">
            <h1>{work.name}</h1>
            <p className="work-title__belong">属于你的气味作品 · {fmtDate(work.createdAt)}</p>
          </div>
        </section>
        {isDemoWork && (
          <p className="v3-demo-stamp"><Sparkles size={12} aria-hidden="true" /> 演示生成 · 本机解读，不含执行级配方</p>
        )}
        {work.tagline && <p className="v4-asset__poem">{work.tagline}</p>}
        {keywords.length > 0 && (
          <ul className="v4-asset__keys" aria-label="这支香最突出的感觉">
            {keywords.map((k) => <li key={k}>{k}</li>)}
          </ul>
        )}
        <div className="v4-asset__actions">
          <button type="button" className="app-btn app-btn--primary" onClick={() => navigate('/app/me')}>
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
              {work.description && <p className="work-desc__story v4-panel__lead">{work.description}</p>}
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
              {!work.description && !roles.length && <p className="v4-panel__note">这件作品还没有气味描述。</p>}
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
              <Portrait groups={work.feelingProfile} />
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
        <p className="why__reason">{interpretation.source}</p>
      )}

      {interpretation?.translation && (
        <div className="why__translation">
          <h3>这些感受，如何成为气味</h3>
          <p>{interpretation.translation}</p>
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
