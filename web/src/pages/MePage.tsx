/**
 * 我的 —— 作品 / 订单 / 账户。
 *
 * 客户要求（照新演示改）
 * ----------------------
 *   顶部一句话 + 一排标签页：我的作品 · 我的订单 · 账户与资料。
 *   账号相关的东西（用户名、用户号、邮箱、收货地址、登录/登出）全部
 *   收进「账户与资料」这一页 —— 首屏不再挂一张身份卡，进来第一眼是作品。
 *
 * 作品卡片点开就是完整的作品页（作品页本身重新拉一次数据，
 * 所以重新打开看到的输入、感受、气味结果和当时付款时是一致的）。
 */
import { useEffect, useState } from 'react';
import { useSurveyStatus } from '../lib/use-survey-status';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Calendar, ChevronRight, ClipboardList, LogOut, Mail, MapPin,
  Plus, Sparkles, Star, Loader2, CheckCircle2, ShoppingBag, Users, Lock,
} from 'lucide-react';
import { FeelingRadar, PendingBadge } from '../components/v2/ScentReport';
import { cardBackground } from '../lib/share-card';
import { groupLevels, legacyFeeling, knownCount, DIM_CN, DIMENSIONS, BAND_LEVEL, bandOf, highDims, type Band, type Feeling24D } from '../lib/dimensions';
import type { SharedSummary } from '../lib/shared-api';

/**
 * 个人气味 IP 的解锁规则（产品定义 V1.0 §5.2）甲方尚未最终确认。
 * 这里按文档的方向做演示：与他人共同确认的共享配方达到一定数量后，
 * 才具备生成「核心个人气味」的条件 —— 页面上一律标注「演示规则 · 待产品确认」，
 * 且不显示「已解锁」，核心配方本身也不开放。
 */
const DEMO_RULE = { requiredShared: 3, minParticipants: 2 };

/** 多件作品的平均档位，用于「气味轨迹」总览（只用于画图）。 */
function averageFeeling(list: Array<Feeling24D | null | undefined>): Feeling24D | null {
  const known = list.filter((f): f is Feeling24D => Boolean(f));
  if (!known.length) return null;
  const out: Feeling24D = {};
  for (const d of DIMENSIONS) {
    const vals = known.map((f) => bandOf(f, d)).filter((b) => b !== 'UNKNOWN');
    if (!vals.length) continue;
    const avg = vals.reduce((s, b) => s + BAND_LEVEL[b], 0) / vals.length;
    out[d] = (avg >= 0.8 ? 'HIGH' : avg >= 0.45 ? 'MEDIUM' : 'LOW') as Band;
  }
  return out;
}

import { AppShell, AppLoading } from '../components/AppShell';
import { BirthdayTripletPicker } from '../components/BirthdayTripletPicker';
import { WorkCard } from '../components/WorkCard';
import { useAuth, type UserProfile } from '../lib/auth';
import { GROWTH_LEVELS, computeGrowthProfile, parseAstroWuxing, type GrowthStatus } from '../lib/astro-wuxing';
import { isDemo, localPreview } from '../lib/demo-mode';
import { listDemoWorks } from '../lib/demo-engine';

interface Asset {
  id: string;
  name: string;
  tagline: string;
  description: string;
  certificateId: string;
  cover: string | null;
  listingId: string | null;
  createdAt: string;
  /** 作品卡上的感受小标签，取自画像的 high 值。 */
  feelings?: string[];
  cardTone?: string;
  feelingProfile?: { label: string; high: string[]; low: string[] }[];
  feeling24D?: Feeling24D | null;
}

interface Order {
  id: string;
  orderNumber: string;
  kind: 'TOPUP' | 'FORMULA';
  statusLabel: string;
  paymentStage: 'UNPAID' | 'REVIEW' | 'DONE' | 'CANCELLED';
  amount: string;
  createdAt: string;
  reviewedAt: string | null;
  rating: number | null;
  sourceText: string | null;
  asset: { id: string; name: string | null } | null;
}

type OrderTab = 'UNPAID' | 'PAID' | 'REVIEW';

/** 三个大标签。 */
type MeTab = 'WORKS' | 'ORDERS' | 'ACCOUNT';

const ME_TABS: Array<{ id: MeTab; label: string }> = [
  { id: 'WORKS', label: '我的作品' },
  { id: 'ORDERS', label: '我的订单' },
  { id: 'ACCOUNT', label: '账户与资料' },
];

const ORDER_TABS: Array<{ id: OrderTab; label: string }> = [
  { id: 'UNPAID', label: '待付款' },
  { id: 'PAID', label: '已付款' },
  { id: 'REVIEW', label: '待评价' },
];

function fmtDay(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function MePage() {
  const navigate = useNavigate();
  const { user, loading, logout, setUser, refresh } = useAuth();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const location = useLocation();
  const surveyStatus = useSurveyStatus(user?.id);
  const hasSurvey = surveyStatus === 'completed';
  const goToSurvey = location.hash === '#survey' && new URLSearchParams(location.search).get('tab') === 'account';
  const [tab, setTab] = useState<OrderTab>('UNPAID');
  /** 「我的」下面的三个大标签，默认落在作品上。 */
  const [showAllWorks, setShowAllWorks] = useState(false);
  const [meTab, setMeTab] = useState<MeTab>(goToSurvey ? 'ACCOUNT' : 'WORKS');
  useEffect(() => {
    if (!goToSurvey || loading || !user || !assets || meTab !== 'ACCOUNT' || surveyStatus === 'loading') return;
    const frame = requestAnimationFrame(() => document.getElementById('survey')?.scrollIntoView({block:'center'}));
    return () => cancelAnimationFrame(frame);
  }, [goToSurvey, loading, user, assets, meTab, surveyStatus]);
  const [editing, setEditing] = useState<'email' | 'address' | 'birthday' | null>(null);
  const [reviewing, setReviewing] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shared, setShared] = useState<SharedSummary[] | null>(null);

  useEffect(() => {
    if (!loading && !user && !isDemo()) navigate('/app/login', { replace: true });
  }, [loading, user, navigate]);

  const loadAssets = () => {
    fetch('/api/me/assets', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const saved = localPreview ? listDemoWorks().map(w => ({ ...w, listingId: null })) : [];
        setAssets([...saved, ...(d.assets ?? [])]);
      })
      .catch(() => setAssets([]));
  };

  const loadOrders = () => {
    fetch('/api/me/orders', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setOrders(d.orders ?? []))
      .catch(() => setOrders([]));
  };

  useEffect(() => {
    if (!user) return;
    loadAssets();
    loadOrders();
    fetch('/api/shared', { cache: 'no-store' })
      .then((r) => r.json()).then((d) => setShared(d.projects ?? [])).catch(() => setShared([]));
  }, [user]);

  if (loading) return <AppShell><AppLoading label="正在读取账号" /></AppShell>;
  if (!user) return isDemo() ? <DemoMe /> : null;

  /** 第一步：发验证码。 */
  const sendEmailCode = async (email: string) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/me/email/send-code', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '发送失败');
      return { ok: true as const, minutes: d.expiresInMinutes as number };
    } catch (e) {
      setError(e instanceof Error ? e.message : '发送失败');
      return { ok: false as const };
    } finally { setBusy(false); }
  };

  /** 第二步：验码并绑定。 */
  const verifyEmailCode = async (email: string, code: string) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/me/email/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '验证失败');
      setUser(d.user as UserProfile);
      setEditing(null);
      setNotice('邮箱绑定成功');
    } catch (e) {
      setError(e instanceof Error ? e.message : '验证失败');
    } finally { setBusy(false); }
  };

  const saveAddress = async (address: { receiver: string; phone: string; detail: string }) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/me/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '保存失败');
      setUser(d.user as UserProfile);
      setEditing(null);
      setNotice('地址存好了');
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally { setBusy(false); }
  };

  const saveBirthday = async (birthday: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
      setError('请完整选择出生年、月、日');
      return;
    }
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/me/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthday }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '保存失败');
      setUser(d.user as UserProfile);
      void refresh();
      setEditing(null);
      setNotice('星盘与五行档案已点亮');
      window.setTimeout(() => setNotice(''), 2600);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally { setBusy(false); }
  };

  const submitReview = async (order: Order, rating: number, text: string) => {
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/me/orders/${encodeURIComponent(order.id)}/review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, text }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '评价失败');
      setReviewing(null);
      setNotice('谢谢，评价收到了');
      loadOrders();
      window.setTimeout(() => setNotice(''), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : '评价失败');
    } finally { setBusy(false); }
  };

  // 分三档。
  //
  // 说明：「已付款」天然是「待评价」的超集 —— 香配方由客服确认后**立即交付**，
  // 所以一笔订单确认后就同时属于这两者。
  //   待付款 = 还没付
  //   已付款 = 已付的全部（记录视角）
  //   待评价 = 已付但还没评价（待办视角）
  // 因此只在「待付款」「待评价」上显示计数 —— 两个待办数才是用户要看的，
  // 「已付款」显示数字会让人误以为有重复。
  const allOrders = orders ?? [];
  const byTab = (t: OrderTab): Order[] => {
    if (t === 'UNPAID') return allOrders.filter((o) => o.paymentStage === 'UNPAID');
    if (t === 'REVIEW') return allOrders.filter((o) => o.paymentStage === 'REVIEW');
    return allOrders.filter((o) => o.paymentStage === 'REVIEW' || o.paymentStage === 'DONE');
  };
  const shownOrders = byTab(tab);

  const worksCount = assets?.length ?? 0;
  const confirmedOrdersCount = allOrders.filter(
    (o) => o.paymentStage === 'REVIEW' || o.paymentStage === 'DONE',
  ).length;
  const astro = parseAstroWuxing(user.birthday);
  const growth = computeGrowthProfile({
    hasBirthday: Boolean(astro),
    worksCount,
    confirmedOrdersCount,
    hasSurvey,
  });
  // 计入解锁的共享配方：已共同确认、至少 2 人留下线索、且我也留下了线索。
  const countedShared = (shared ?? []).filter((x) =>
    x.status === 'confirmed' && x.contributorsCount >= DEMO_RULE.minParticipants && x.iContributed).length;
  const track = (assets ?? []).map(a => ({
    work: a, feeling: knownCount(a.feeling24D) ? a.feeling24D : legacyFeeling(a.feelingProfile),
  }));
  // 逐轴平均，避免先把均值舍入为三档，抹掉作品之间的差异。
  const profiles = track.filter(item => item.feeling).map(item => groupLevels(item.feeling));
  const trajectory = profiles.length ? profiles[0].map(({ label }, axis) => {
    const values = profiles.map(profile => profile[axis]).filter(level => level.known);
    const sum = values.reduce((total, level) => total + level.value, 0);
    return { label, known: values.length, value: values.length ? sum / values.length : 0 };
  }) : null;
  const passportCode = user.uid ? `NO. ${user.uid}` : 'NO. SP-0001';

  return (
    <AppShell title="我的" onSurvey={surveyStatus === 'open' ? () => navigate('/app/survey') : undefined}>
      <div className="me-page-v5">
        <div className="v4-me-side">
        {/* 1. 顶部重头戏：深林绿黑金「个人气味 IP 护照卡」 */}
        <section className="me-passport" aria-label="个人气味 IP 护照卡">
          <span className="me-passport__glow" aria-hidden="true" />
          <svg className="me-passport__ornament" viewBox="0 0 220 150" fill="none" aria-hidden="true">
            <circle cx="164" cy="64" r="52" stroke="#E6C783" strokeWidth="0.9" strokeDasharray="3 5" opacity="0.36" />
            <ellipse cx="164" cy="64" rx="74" ry="24" transform="rotate(-16 164 64)" stroke="#FAF7F0" strokeWidth="0.8" opacity="0.18" />
            <path
              d="M164 28C164 28 146 54 146 71C146 80.94 154.06 89 164 89C173.94 89 182 80.94 182 71C182 54 164 28 164 28Z"
              stroke="#E6C783"
              strokeWidth="1.05"
              opacity="0.46"
            />
            <circle cx="114" cy="42" r="2" fill="#E6C783" opacity="0.7" />
          </svg>

          <div className="me-passport__top">
            <span className="me-passport__eyebrow">PERSONAL SCENT IP · 个人气味档案</span>
            <span className="me-passport__code font-mono">{passportCode}</span>
          </div>

          <div className="me-passport__identity">
            <div className="me-passport__name-row">
              <h1>{user.username}</h1>
              <span className="me-passport__lv-badge">
                {growth.current.code} · {growth.current.title}
              </span>
            </div>
            <div className="me-passport__seal-row">
              {astro ? (
                <button
                  type="button"
                  className="me-passport__seal"
                  onClick={() => { setEditing('birthday'); setError(''); }}
                  title="点击修改生日"
                >
                  <Sparkles size={12} />
                  <span>{astro.zodiac.symbol} {astro.sealText}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="me-passport__seal me-passport__seal--empty"
                  onClick={() => { setEditing('birthday'); setError(''); }}
                >
                  <Sparkles size={12} />
                  <span>填生日点亮星盘五行印章 +15</span>
                </button>
              )}
              <span className="me-passport__motto">把生活，慢慢留下。</span>
            </div>
          </div>

          <div className="me-passport__divider" aria-hidden="true">
            <span />
            <i>◇</i>
            <span />
          </div>

          <div className="me-passport__stats">
            <div className="me-passport__stat">
              <span>气味作品</span>
              <strong>{worksCount}</strong>
            </div>
            <div className="me-passport__stat">
              <span>共同确认</span>
              <strong>{countedShared}</strong>
            </div>
            <div className="me-passport__stat">
              <span>成长值</span>
              <strong className="is-stage">{growth.points} pt</strong>
            </div>
          </div>

          <div className="me-passport__progress">
            <div className="me-passport__progress-copy">
              <span>
                {growth.next ? (
                  <>
                    距离 <em>{growth.next.code} {growth.next.title}</em> 还差 <em>{growth.pointsToNext}</em> 成长值 · {growth.next.perk}
                  </>
                ) : (
                  <>
                    已达成最高等级 <em>{growth.current.code} {growth.current.title}</em> · {growth.current.perk}
                  </>
                )}
              </span>
            </div>
            <div
              className="me-passport__bar"
              role="progressbar"
              aria-valuenow={growth.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ width: `${growth.progressPercent}%` }} />
            </div>
            <div style={{ marginTop: 8 }}><PendingBadge /></div>
          </div>
        </section>

        {/* V2：个人气味 IP —— 轨迹（单人作品）+ 解锁条件（共享配方），规则待确认 */}
        <section className="ss-card" aria-label="个人气味 IP">
          <div className="ss-row ss-row--between">
            <h3>我的气味轨迹</h3>
            <span className="ss-meta">{assets === null ? '读取中…' : `${worksCount} 件作品`}</span>
          </div>
          {trajectory && (
            <div className="ss-traj-summary">
              <FeelingRadar summary={trajectory} size={232} label="有画像作品的平均气味方向" />
              <p className="ss-stat">综合 {profiles.length} 件作品 · 未记录的方向不计入平均</p>
            </div>
          )}
          {track.length ? (
            <>
            <div className="ss-traj" id="scent-trajectory" aria-label="每件作品的气味方向">
              {(showAllWorks ? track : track.slice(0, 2)).map(({work, feeling}) => (
                <button key={work.id} type="button" className="ss-traj__item" onClick={() => navigate(`/app/asset/${work.id}`)}>
                  <div className="ss-traj__art" style={cardBackground(work)}>
                    {feeling ? <FeelingRadar feeling={feeling} size={120} label={work.name} /> : '暂无画像'}
                  </div>
                  <strong>{work.name}</strong>
                  <small>{fmtDay(work.createdAt)}</small>
                </button>
              ))}
            </div>
            {worksCount > 2 && (
              <button type="button" className="ss-traj-toggle" aria-controls="scent-trajectory"
                aria-expanded={showAllWorks} onClick={() => setShowAllWorks(!showAllWorks)}>
                {showAllWorks ? '收起作品' : `展开全部 ${worksCount} 件作品`}
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            )}
            </>
          ) : assets !== null && <p>留下第一件作品后，这里会画出你的气味方向。</p>}
          <GrowthLadder growth={growth} />
          <button type="button" className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 12 }} onClick={() => navigate('/app/shared')}>
            <Users size={15} /> 共同创作{shared && shared.length ? ` · ${shared.length} 个进行中/已完成` : ''}
          </button>
        </section>

        </div>

        <div className="v4-me-main">
        {/* 2. 三栏暖宣纸圆角胶囊分段器 */}
        <nav className="me-tabbar me-tabbar--pill" role="tablist" aria-label="我的">
          {ME_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={meTab === t.id}
              className={meTab === t.id ? 'is-on' : ''}
              onClick={() => {
                if (goToSurvey) navigate('/app/me', {replace:true});
                setMeTab(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {notice && <p className="me-notice">{notice}</p>}

        {/* ── ① 我的作品 ── */}
        {meTab === 'WORKS' && (
          <section className="me-panel">
            {assets === null ? (
              <AppLoading label="读取作品" />
            ) : assets.length === 0 ? (
              <div className="me-empty-card">
                <div className="me-empty-card__icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none" width="44" height="44">
                    <circle cx="24" cy="24" r="21" stroke="#C8A45D" strokeWidth="1" strokeDasharray="3 4" opacity="0.65" />
                    <path
                      d="M24 10C24 10 15 22.5 15 29C15 33.97 19.03 38 24 38C28.97 38 33 33.97 33 29C33 22.5 24 10 24 10Z"
                      stroke="#18362B"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M24 17.5C24 17.5 19.2 24.5 19.2 28.5C19.2 31.15 21.35 33.3 24 33.3C26.65 33.3 28.8 31.15 28.8 28.5C28.8 24.5 24 17.5 24 17.5Z"
                      stroke="#C8A45D"
                      strokeWidth="1.15"
                    />
                  </svg>
                </div>
                <h2>你的第一缕气味，正等待被记录</h2>
                <p>上传一张照片或一段心情，生成你的首份数字气味作品</p>
                <div className="me-empty-card__actions">
                  <Link to="/app/make" className="app-btn app-btn--primary me-empty-card__btn">
                    去调第一支香 <ArrowRight size={15} />
                  </Link>
                  <Link to="/app/market" className="app-btn app-btn--ghost me-empty-card__btn me-empty-card__btn--gold">
                    逛逛气味市集
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <p className="me-count"><span>私人作品收藏册</span><span>{assets.length} 件作品</span></p>
                <div className="work-list">
                  {assets.map((a) => (
                    <WorkCard
                      key={a.id}
                      work={a}
                      onOpen={() => navigate(`/app/asset/${a.id}`)}
                    />
                  ))}
                </div>
              </>
            )}
            {assets && assets.length > 0 && (
              <button
                type="button"
                className="app-btn app-btn--primary app-btn--block"
                onClick={() => navigate('/app/make')}
              >
                <Plus size={15} /> 再留下一件作品
              </button>
            )}
          </section>
        )}

        {/* ── ② 我的订单 ── */}
        {meTab === 'ORDERS' && (
          <section className="me-panel">
            <nav className="me-tabs">
              {ORDER_TABS.map((t) => {
                // 「已付款」不显示计数 —— 它包含「待评价」，显示数字会显得重复
                const n = t.id === 'PAID' ? 0 : byTab(t.id).length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={tab === t.id ? 'is-on' : ''}
                    onClick={() => setTab(t.id)}
                  >
                    {t.label}{n > 0 && <em>{n}</em>}
                  </button>
                );
              })}
            </nav>

            {orders === null ? (
              <AppLoading label="读取订单" />
            ) : shownOrders.length === 0 ? (
              <div className="me-empty-card me-empty-card--compact">
                <span className="me-empty-card__mini-icon" aria-hidden="true">
                  <ShoppingBag size={20} />
                </span>
                <h2>{tab === 'UNPAID' ? '没有待付款的订单' : '这里还没有订单'}</h2>
                <p>挑选一段生活片段，随时开启你的专属调香记录</p>
                <div className="me-empty-card__actions">
                  <Link to="/app/make" className="app-btn app-btn--primary me-empty-card__btn">
                    去调一支 <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="me-orders">
                {shownOrders.map((o) => (
                  <li key={o.id} className={`me-order me-order--${o.paymentStage.toLowerCase()}`}>
                    <Link to={`/app/order/${o.id}`} className="me-order__main">
                      <span className="me-order__top">
                        <span className={`me-order__badge me-order__badge--${o.paymentStage.toLowerCase()}`}>
                          {o.statusLabel}
                        </span>
                        <strong className="font-mono">{o.orderNumber}</strong>
                        <em>{fmtDay(o.createdAt)}</em>
                      </span>
                      <span className="me-order__mid">
                        <span className="me-order__amount">¥{o.amount}</span>
                      </span>
                      {o.sourceText && <span className="me-order__src">{o.sourceText}</span>}
                    </Link>

                    {/* 待付款：显示「去付款」 */}
                    {o.paymentStage === 'UNPAID' && (
                      <div className="me-order__foot">
                        <Link to={`/app/order/${o.id}`} className="app-btn app-btn--primary me-order__btn">
                          去付款
                        </Link>
                      </div>
                    )}
                    {/* 待评价：显示「评价」 */}
                    {o.paymentStage === 'REVIEW' && (
                      <div className="me-order__foot">
                        <button
                          type="button"
                          className="app-btn app-btn--ghost me-order__btn"
                          onClick={() => { setError(''); setReviewing(o); }}
                        >
                          <Star size={15} /> 评价
                        </button>
                        {o.asset?.id && (
                          <Link to={`/app/asset/${o.asset.id}`} className="app-btn app-btn--primary me-order__btn">
                            看作品
                          </Link>
                        )}
                      </div>
                    )}
                    {/* 已评价 */}
                    {o.paymentStage === 'DONE' && (
                      <div className="me-order__foot">
                        <span className="me-order__stars">
                          {Array.from({ length: 5 }, (_, i) => (
                            <Star
                              key={i}
                              size={13}
                              fill={i < (o.rating ?? 0) ? 'currentColor' : 'none'}
                            />
                          ))}
                          <em>已评价</em>
                        </span>
                        {o.asset?.id && (
                          <Link to={`/app/asset/${o.asset.id}`} className="app-btn app-btn--ghost me-order__btn">
                            看作品
                          </Link>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ── ③ 账户与资料 ── */}
        {meTab === 'ACCOUNT' && (
          <section className="me-panel">
            <div className="me-account-card">
              <div className="me-account">
                <span className="me-account__avatar">{user.username.slice(0, 1).toUpperCase()}</span>
                <div className="me-account__body">
                  <strong>{user.username}</strong>
                  <small className="font-mono">{user.uid}</small>
                </div>
              </div>

              <div className="app-rows">
                <button type="button" className="app-row" onClick={() => { setEditing('birthday'); setError(''); }}>
                  <Calendar size={18} className="app-row__icon" />
                  <span className="app-row__body">
                    <strong>生日与星盘五行</strong>
                    <small>{astro ? `${astro.birthday} · ${astro.sealText}` : '填写后自动点亮护照卡印章（+15 成长值）'}</small>
                  </span>
                  <span className="app-row__value">{user.birthday ? '修改' : '填写'}</span>
                  <ChevronRight size={17} className="app-row__arrow" />
                </button>
                <button type="button" className="app-row" onClick={() => { setEditing('email'); setError(''); }}>
                  <Mail size={18} className="app-row__icon" />
                  <span className="app-row__body">
                    <strong>登录邮箱</strong>
                    <small>{user.email ?? '未绑定'}</small>
                  </span>
                  <span className="app-row__value">{user.email ? '修改' : '绑定'}</span>
                  <ChevronRight size={17} className="app-row__arrow" />
                </button>
                <button type="button" className="app-row" onClick={() => { setEditing('address'); setError(''); }}>
                  <MapPin size={18} className="app-row__icon" />
                  <span className="app-row__body">
                    <strong>收货地址</strong>
                    <small>{user.address?.detail || '未填写'}</small>
                  </span>
                  <span className="app-row__value">{user.address?.detail ? '修改' : '填写'}</span>
                  <ChevronRight size={17} className="app-row__arrow" />
                </button>
                <button id="survey" type="button" className="app-row" disabled={surveyStatus === 'loading'}
                  onClick={() => navigate('/app/survey')}>
                  <ClipboardList size={18} className="app-row__icon" />
                  <span className="app-row__body">
                    <strong>用户调查问卷</strong>
                    <small>{hasSurvey ? '查看官方抖音二维码' : '帮助 SUNSHINE 持续打磨调香体验'}</small>
                  </span>
                  <span className="app-row__value">{hasSurvey ? '已完成' : surveyStatus === 'loading' ? '查询中' : '填写'}</span>
                  {hasSurvey ? <CheckCircle2 size={17} /> : <ChevronRight size={17} className="app-row__arrow" />}
                </button>
              </div>
            </div>

            <p className="app-hint">
              邮箱用来收验证码、也是登录方式之一。收货地址只在实体制作用得上，
              目前生成的是数字作品，可以先不填。
              生日、星座、MBTI 这类内容都是可选的创作线索，每次创作时选，不填写也能完成。
            </p>

            <p className="app-hint" style={{ marginTop: 12 }}>
              注册于 {new Date(user.createdAt).toLocaleDateString('zh-CN')}
            </p>

            <button
              type="button"
              className="app-btn app-btn--ghost app-btn--block me-logout"
              onClick={async () => {
                try {
                  await logout();
                  navigate('/app/login', { replace: true });
                } catch (e) {
                  window.alert(e instanceof Error ? e.message : '退出未完成，请重试');
                }
              }}
            >
              <LogOut size={16} /> 退出登录
            </button>
          </section>
        )}
        </div>
      </div>

      {editing && (
        <EditSheet
          kind={editing}
          user={user}
          busy={busy}
          error={error}
          onClose={() => setEditing(null)}
          onSendEmailCode={sendEmailCode}
          onVerifyEmail={(e, c) => void verifyEmailCode(e, c)}
          onSaveAddress={saveAddress}
          onSaveBirthday={(b) => void saveBirthday(b)}
        />
      )}

      {reviewing && (
        <ReviewSheet
          order={reviewing}
          busy={busy}
          error={error}
          onClose={() => setReviewing(null)}
          onSubmit={(r, t) => void submitReview(reviewing, r, t)}
        />
      )}
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 评价弹层
// ---------------------------------------------------------------------------

function ReviewSheet({
  order, busy, error, onClose, onSubmit,
}: {
  order: Order;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (rating: number, text: string) => void;
}) {
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet__handle" />
        <h2>评价这一单</h2>
        <p className="app-hint" style={{ marginTop: -8, marginBottom: 14 }}>
          订单 {order.orderNumber}
          {order.asset?.name ? ` · ${order.asset.name}` : ''}
        </p>

        <span className="sheet__label">打几分</span>
        <div className="review-stars">
          {Array.from({ length: 5 }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${i + 1} 星`}
              onClick={() => setRating(i + 1)}
              className={i < rating ? 'is-on' : ''}
            >
              <Star size={26} fill={i < rating ? 'currentColor' : 'none'} />
            </button>
          ))}
        </div>

        <label className="app-field" style={{ marginTop: 14 }}>
          <span>想说点什么 <small style={{ color: 'var(--sf-ink-4)' }}>可不写</small></span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            placeholder="闻起来怎么样？和想象的一样吗？"
            style={{ minHeight: 88 }}
          />
        </label>

        {error && <p className="app-error">{error}</p>}

        <div className="sheet__actions">
          <button type="button" className="app-btn app-btn--ghost" onClick={onClose}>取消</button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            disabled={busy}
            onClick={() => onSubmit(rating, text.trim())}
          >
            {busy ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            {busy ? '提交中' : '提交评价'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditSheet({
  kind, user, busy, error, onClose, onSendEmailCode, onVerifyEmail, onSaveAddress, onSaveBirthday,
}: {
  kind: 'email' | 'address' | 'birthday';
  user: UserProfile;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSendEmailCode: (email: string) => Promise<{ ok: boolean; minutes?: number }>;
  onVerifyEmail: (email: string, code: string) => void;
  onSaveAddress: (a: { receiver: string; phone: string; detail: string }) => void;
  onSaveBirthday: (birthday: string) => void;
}) {
  const [email, setEmail] = useState(user.email ?? '');
  const [code, setCode] = useState('');
  /** 验证码是否已发出 —— 决定显示「获取验证码」还是输码框。 */
  const [sent, setSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [receiver, setReceiver] = useState(user.address?.receiver ?? '');
  const [phone, setPhone] = useState(user.address?.phone ?? '');
  const [detail, setDetail] = useState(user.address?.detail ?? '');
  const [birthday, setBirthday] = useState(user.birthday ?? '');
  const previewAstro = parseAstroWuxing(birthday);

  // 重发倒计时，避免用户连点我们的邮件配额
  useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const doSend = async () => {
    const r = await onSendEmailCode(email.trim());
    if (r.ok) {
      setSent(true);
      setCountdown(60);
    }
  };

  const emailReady = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet__handle" />
        <h2>{kind === 'email' ? '绑定邮箱' : kind === 'birthday' ? '生日与星盘五行档案' : '收货地址'}</h2>
        {kind === 'birthday' ? (
          <>
            <div className="app-field">
              <span>出生日期</span>
              <BirthdayTripletPicker
                value={birthday}
                onChange={setBirthday}
              />
            </div>
            {previewAstro ? (
              <div className="astro-sheet-preview">
                <strong>{previewAstro.zodiac.symbol} {previewAstro.sealText}</strong>
                <p>补位香向：{previewAstro.wuxing.balanceElement} · {previewAstro.wuxing.scentDirection}</p>
                <small>{previewAstro.wuxing.balanceNote}</small>
              </div>
            ) : (
              <p className="app-hint">
                选择出生日期后，将自动推算星座与五行气场印章，并在护照卡和调香结果页为你开启专属解读。
              </p>
            )}
          </>
        ) : kind === 'email' ? (
          <>
            <label className="app-field">
              <span>邮箱地址</span>
              <input
                type="email" value={email}
                onChange={(e) => { setEmail(e.target.value); setSent(false); }}
                placeholder="yourname@qq.com" autoCapitalize="none" autoCorrect="off"
                disabled={sent}
              />
            </label>
            <p className="app-hint">暂时只支持 qq.com / 163.com / gmail.com。</p>

            {/* 第二步：输验证码 */}
            {sent && (
              <>
                <label className="app-field" style={{ marginTop: 14 }}>
                  <span>验证码</span>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 位数字" inputMode="numeric" autoComplete="one-time-code"
                    maxLength={6}
                  />
                </label>
                <p className="app-hint">
                  验证码已发到 {email.trim()}，10 分钟内有效。
                </p>
              </>
            )}
          </>
        ) : (
          <>
            <label className="app-field">
              <span>收货人</span>
              <input value={receiver} onChange={(e) => setReceiver(e.target.value)} placeholder="姓名" maxLength={40} />
            </label>
            <label className="app-field">
              <span>手机号</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="用于配送联系" inputMode="tel" maxLength={30} />
            </label>
            <label className="app-field">
              <span>详细地址</span>
              <textarea
                value={detail} onChange={(e) => setDetail(e.target.value)}
                placeholder="省 / 市 / 区 / 街道门牌" maxLength={240}
                style={{ minHeight: 96 }}
              />
            </label>
          </>
        )}
        {error && <p className="app-error">{error}</p>}
        <div className="sheet__actions">
          <button type="button" className="app-btn app-btn--ghost" onClick={onClose}>取消</button>
          {kind === 'birthday' ? (
            <button
              type="button"
              className="app-btn app-btn--primary"
              disabled={busy}
              onClick={() => onSaveBirthday(birthday.trim())}
            >
              {busy ? <Loader2 size={16} className="spin" /> : null}
              {busy ? '保存中' : '保存星盘档案'}
            </button>
          ) : kind === 'email' ? (
            sent ? (
              <button
                type="button"
                className="app-btn app-btn--primary"
                disabled={busy || code.length !== 6}
                onClick={() => onVerifyEmail(email.trim(), code)}
              >
                {busy ? <Loader2 size={16} className="spin" /> : null}
                {busy ? '验证中' : '完成绑定'}
              </button>
            ) : (
              <button
                type="button"
                className="app-btn app-btn--primary"
                disabled={busy || !emailReady}
                onClick={() => void doSend()}
              >
                {busy ? <Loader2 size={16} className="spin" /> : null}
                {busy ? '发送中' : '获取验证码'}
              </button>
            )
          ) : (
            <button
              type="button"
              className="app-btn app-btn--primary"
              disabled={busy}
              onClick={() => onSaveAddress({ receiver: receiver.trim(), phone: phone.trim(), detail: detail.trim() })}
            >
              {busy ? <Loader2 size={16} className="spin" /> : null}
              {busy ? '保存中' : '保存'}
            </button>
          )}
        </div>

        {/* 已发码时给一个重发入口 */}
        {kind === 'email' && sent && (
          <button
            type="button"
            className="sheet__resend"
            disabled={countdown > 0 || busy}
            onClick={() => void doSend()}
          >
            {countdown > 0 ? `${countdown} 秒后可重新发送` : '没收到？重新发送'}
          </button>
        )}
      </div>
    </div>
  );
}

/** 演示模式、未登录时的「我的」：只展示本机生成的演示作品与气味轨迹。 */
function DemoMe() {
  const navigate = useNavigate();
  const works = listDemoWorks();
  const avg = averageFeeling(works.map((w) => w.feeling24D));
  return (
    <AppShell title="我的" onSurvey={() => navigate('/app/survey')}>
      <div className="v3-reveal v4-me">
        <p className="v3-demo-stamp v4-me__stamp">演示模式 · 作品只保存在这台设备上</p>
        <section className="ss-card v4-me__side">
          <h3>我的气味轨迹</h3>
          {avg ? (
            <>
              <FeelingRadar feeling={avg} label="所有作品叠加后的六组强度" />
              <p className="ss-lead">把这台设备上 {works.length} 件作品叠在一起：{highDims(avg).slice(0, 5).map((d) => DIM_CN[d]).join('、') || '还在形成中'}。</p>
            </>
          ) : <p className="ss-lead">还没有作品。去调一支，轨迹会从第一件作品开始。</p>}
          <GrowthLadder growth={computeGrowthProfile({ hasBirthday: false, worksCount: works.length, confirmedOrdersCount: 0, hasSurvey: false })} />
        </section>
        <div className="v4-me__main">
          <div className="v4-me__works">
            {works.map((w) => (
              <WorkCard
                key={w.id}
                work={{ ...w, feelings: w.interpretation?.feelings?.slice(0, 3) }}
                onOpen={() => navigate(`/app/asset/${w.id}`)}
              />
            ))}
          </div>
          <button type="button" className="app-btn app-btn--primary app-btn--block v4-me__cta" onClick={() => navigate('/app/make')}>
            再调一支
          </button>
        </div>
      </div>
    </AppShell>
  );
}

/** 4 级个人气味 IP 成长阶梯（规则待产品确认）。 */
function GrowthLadder({ growth }: { growth: GrowthStatus }) {
  return (
    <div className="v3-ladder" aria-label="个人气味 IP 成长等级">
      <div className="v3-ladder__head">
        <span>个人气味 IP · 成长等级</span>
        <PendingBadge />
      </div>
      <ol>
        {GROWTH_LEVELS.map((lv) => {
          const state = growth.points >= lv.minPoints
            ? (lv.level === growth.current.level ? 'is-current' : 'is-done')
            : 'is-todo';
          return (
            <li key={lv.level} className={`v3-ladder__lv ${state}`}>
              <i aria-hidden="true">{state === 'is-todo' ? <Lock size={11} /> : lv.level}</i>
              <span>
                <b>{lv.code} {lv.title}</b>
                <small>{lv.perk}</small>
              </span>
              <em>{lv.minPoints} pt</em>
            </li>
          );
        })}
      </ol>
      <p className="v3-ladder__rule">成长值：填写生日 +15 · 每件作品 +25 · 每笔完成的订单 +60 · 参与调查问卷 +20</p>
    </div>
  );
}
