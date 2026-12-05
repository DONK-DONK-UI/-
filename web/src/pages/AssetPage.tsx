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
import { AstroReverseCard } from '../components/AstroReverseCard';
import { useAuth } from '../lib/auth';
import { displayCover } from '../lib/cover-style';
import { glossOf, GROUP_GLOSS } from '../lib/feeling-glossary';
import { EvidenceList, FeelingRadar, GroupBands, SsSection } from '../components/v2/ScentReport';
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
  let no = 0;
  const nextNo = () => String(++no).padStart(2, '0');

  return (
    <AppShell title="作品档案" back>
      <div className="v3-reveal">
      {/* ── 封面 ── */}
      <section className="asset-cover">
        <img src={displayCover(work.cover)} alt="" />
        <div className="asset-cover__shade" />
        <span className="asset-cover__brand" aria-hidden="true">SUNSHINE<small>DIGITAL SCENT / PERSONAL EDITION</small></span>
        <div className="work-title">
          <h1>{work.name}</h1>
          <p className="work-title__belong">属于你的气味作品</p>
        </div>
      </section>
      <div className="work-edition">
        <span>PERSONAL SCENT ARCHIVE</span>
        <span>{fmtDate(work.createdAt)}</span>
      </div>
      {isDemoWork && (
        <p className="v3-demo-stamp"><Sparkles size={12} aria-hidden="true" /> 演示生成 · 本机解读，不含执行级配方</p>
      )}

      {/* ── 气味描述（诗意表达，页面重点） ── */}
      {(work.tagline || work.description) && (
        <SsSection no={nextNo()} en="THE SCENT" title="气味描述">
          {work.tagline && <p className="work-desc__poem">{work.tagline}</p>}
          {work.description && <p className="work-desc__story">{work.description}</p>}
        </SsSection>
      )}

      {/* ── 气味画像：最终这件作品闻起来的特点 ── */}
      {f24 ? (
        <SsSection
          no={nextNo()} en="SCENT PORTRAIT" title="气味画像"
          aside={<span className="ss-meta">{knownCount(f24)} / 24</span>}
        >
          <p className="ss-lead">说的是这件作品闻起来的特点，不是你的性格。点任一方向看解释。</p>
          <FeelingRadar feeling={f24} />
          {highDims(f24).length > 0 && (
            <div className="ss-highs">{highDims(f24).map((d) => <span key={d}>{DIM_CN[d]}</span>)}</div>
          )}
          {userSet.length > 0 && (
            <p className="ss-stat">其中 {userSet.map((d) => DIM_CN[d as Dimension]).join('、')} 来自你的设定或修正</p>
          )}
        </SsSection>
      ) : (
        <Portrait groups={work.feelingProfile} />
      )}

      {/* ── 星盘与五行反向安抚解读 ── */}
      <AstroReverseCard
        scentName={work.name}
        scentSignals={(work.feelingProfile ?? []).flatMap((g) => g.high ?? []).slice(0, 4)}
      />

      {/* ── 香调理论依据（仅展示权威香调映射，不泄露任何原料与克重） ── */}
      {work.evidence_refs && work.evidence_refs.length > 0 && (
        <SsSection no={nextNo()} en="SCENT BASIS" title="香调映射依据">
          <ul className="ss-evidence-refs">
            {work.evidence_refs.map((ref, idx) => (
              <li key={idx}>{ref}</li>
            ))}
          </ul>
        </SsSection>
      )}

      {/* ── 专业技术细节默认折叠手风琴（点击展开 24D 分组条 / 逐维依据 / 气味结构 / 封存边界） ── */}
      <details className="ss-fold">
        <summary className="ss-fold__summary">
          <span>展开专业气味技术档案（24 维分组 / 逐维依据 / 结构分层 / 封存边界）</span>
          <small>点击查看 ⌄</small>
        </summary>
        <div className="ss-fold__body">
          {f24 && (
            <SsSection no={nextNo()} en="24D BANDS" title="24 维分组档位">
              <GroupBands feeling={f24} origins={origins} />
            </SsSection>
          )}

          <WhyThis
            interpretation={work.interpretation}
            sourceText={work.sourceText}
            groups={work.feelingProfile}
            no={nextNo()}
            evidence={work.dimensionEvidence ?? []}
            sources={work.inputSources}
          />

          {roles.length > 0 && (
            <SsSection no={nextNo()} en="STRUCTURE" title="气味结构">
              <p className="ss-lead">这支香由几层不同作用的原料搭起来。这里只说每一层在做什么，具体原料与比例由 SUNSHINE 封存。</p>
              <div className="ss-roles">
                {roles.map(([role, n]) => {
                  const info = ROLE_CN[role] ?? { label: '其他', hint: '辅助整体平衡' };
                  const dims = [...new Set((work.materialRoles ?? [])
                    .filter((m) => m.role === role)
                    .flatMap((m) => m.supportsDimensions ?? [])
                    .map((d) => DIM_CN[d as Dimension])
                    .filter(Boolean))].slice(0, 5);
                  return (
                    <div key={role} className="ss-role">
                      <span className="ss-role__name">{info.label}</span>
                      <span className="ss-role__hint">
                        {info.hint}
                        {dims.length > 0 && <small>支撑：{dims.join('、')}</small>}
                      </span>
                      <span className="ss-role__count">{n}<small>种</small></span>
                    </div>
                  );
                })}
              </div>
            </SsSection>
          )}

          <SsSection no={nextNo()} en="FORMULA" title="配方与边界">
            <div className="ss-lock">
              <Lock size={18} aria-hidden="true" />
              <div>
                <strong>执行级配方已封存</strong>
                <p>原料、比例与工艺不在 App 内展示，也不会随作品转让公开。需要实体制作时，由调香师按这份档案执行。</p>
              </div>
            </div>
            <dl className="ss-kv">
              <dt>作品形态</dt><dd>数字气味作品</dd>
              <dt>实体制作</dt><dd>规划中</dd>
              <dt>作品指纹</dt><dd>用于记录识别，不作为版权或所有权证明</dd>
            </dl>
          </SsSection>
        </div>
      </details>

      {/* ── 保存与下一步 ── */}
      <section className="work-next">
        {/*
          「已保存」只在真的拿到了服务端作品数据时显示。
          走到这里说明资产确实存在（能读到才渲染得出来），
          所以这就是「真实保存成功」；读失败时上面已经走了错误分支。
        */}
        <p className="work-next__saved">
          <CheckCircle2 size={15} /> {isDemoWork ? '已保存在这台设备（演示）' : '已保存到「我的作品」'}
        </p>
        <button
          type="button"
          className="app-btn app-btn--primary app-btn--block"
          onClick={() => navigate('/app/me')}
        >
          查看我的作品 <ArrowRight size={16} />
        </button>
        {work.sourceText && (
          <button
            type="button"
            className="app-btn app-btn--ghost app-btn--block"
            onClick={() => navigate('/app/make', {
              state: { marketInspiration: { text: work.sourceText ?? '', title: `${work.name}的素材` } },
            })}
          >
            <RefreshCw size={15} /> 用这次的素材再调一支
          </button>
        )}
        <button type="button" className="app-btn app-btn--ghost app-btn--block work-next__soon" disabled>
          <Package size={15} /> 实体制作 · 规划中
        </button>
      </section>

      {/* 持有者才有的封面维护入口 */}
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

      {/* ── ⑥ 作品档案 ── */}
      <details className="work-archive">
        <summary>
          <span>作品档案</span>
          <span className="work-archive__code">
            {work.certificateId || '—'} <ChevronDown size={15} />
          </span>
        </summary>
        <dl>
          <dt>作品编号</dt><dd className="font-mono">{work.certificateId || '—'}</dd>
          <dt>创作日期</dt><dd>{fmtDate(work.createdAt)}</dd>
          <dt>作品类型</dt><dd>数字气味作品</dd>
          <dt>作品指纹</dt><dd className="font-mono">{work.fingerprint || '—'}</dd>
        </dl>
        <p>作品指纹用于记录识别，不作为版权或所有权证明。</p>
      </details>

      {error && <p className="app-error">{error}</p>}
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
  interpretation, sourceText, groups, no, evidence, sources,
}: {
  interpretation: Interpretation | null;
  sourceText: string | null;
  groups: FeelingGroup[];
  no: string;
  evidence: Evidence[];
  sources?: Array<{ sourceId: string; kind: string; name?: string }>;
}) {
  const [materialOpen, setMaterialOpen] = useState(false);

  // 服务端没给出解读时，用画像里的 high 顶上 —— 保证这一块不空着，
  // 而且用的还是同一份「筛料时真正用到的结果」。
  const feelings = interpretation?.feelings?.length
    ? interpretation.feelings
    : groups.flatMap((g) => g.high);

  // 没有任何依据时不硬编内容，直接不显示这一块
  if (!feelings.length && !sourceText && !evidence.length) return null;

  return (
    <SsSection no={no} en="WHY THIS SCENT" title="为什么是这个气味" id="why">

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
          <EvidenceList evidence={evidence} sources={sources} />
        </>
      )}
    </SsSection>
  );
}

export { fmtDate };
