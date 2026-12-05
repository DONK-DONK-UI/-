/**
 * 管理后台 —— App 订单处理。
 *
 * 为什么新开一个页面：
 *   原来的 /admin 接的是 presale 那套（8 月的支付宝预售），
 *   数据文件在线上已经不存在了，所以打开永远是空的。
 *   App 的订单写在 app-orders.json，接口是 /api/admin/app-orders，
 *   两边互不相通 —— 客户在 App 下单，客服在旧后台看不到。
 *
 * 这个页面对准客服的实际动作：看到待确认 → 收款 → 点通过。
 * 手机端也能用（客服很可能就在手机上处理）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check, CircleDollarSign, ClipboardList, Clock, FlaskConical, Loader2, LogOut,
  RefreshCw, Truck,
  ShoppingBag, Sparkles, Wallet,
} from 'lucide-react';

interface Stats {
  total: number;
  pending: number;
  confirmed: number;
  cancelled: number;
  revenueCents: number;
}

interface Order {
  id: string;
  orderNumber: string;
  kind: 'TOPUP' | 'FORMULA' | 'PERFUME';
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
  statusLabel: string;
  amount: string;
  createdAt: string;
  confirmedAt?: string;
  username: string;
  uid: string;
  sourceText?: string | null;
  nameCandidates?: string[] | null;
  tagline?: string | null;
  certificateId?: string | null;
  assetId?: string | null;
  // 实物发货
  specLabel?: string | null;
  shippingStage?: string | null;
  shippingLabel?: string | null;
  carrier?: string | null;
  trackingNumber?: string | null;
  shippingNote?: string | null;
  shipping?: { receiver: string; phone: string; detail: string } | null;
}

type Filter = 'PENDING' | 'ALL' | 'CONFIRMED' | 'CANCELLED';

/** 单个瓶型的无火香薰下料单（支持 10ml / 30ml / 50ml）。 */
interface BatchGuideItem {
  material_id: string;
  name: string;
  role?: string;
  percentage: number;
  weight_g: number;
  drops: number;
}

interface BatchGuide {
  volume_ml: number;
  total_weight_g: number;
  concentrate_weight_g: number;
  carrier_weight_g: number;
  total_drops: number;
  ingredients: BatchGuideItem[];
}

interface DiffuserSystem {
  carrier_name?: string;
  concentrate_ratio_pct?: number;
  carrier_ratio_pct?: number;
  grams_per_drop?: number;
  note?: string;
}

interface PresetMatchMeta {
  preset_id: string;
  name: string;
  tier: string;
  badge: string;
  starting_price_text: string;
  score?: number;
}

/** 配方明细 —— 客服照着这个下料。只从管理端接口取。 */
interface FormulaDetail {
  certificateId: string;
  displayCode: string;
  materialCount: number;
  totalPercentage: number;
  designIntent: string;
  preset_match?: PresetMatchMeta | null;
  ingredients: Array<{
    materialId: string;
    name: string;
    percentage: number;
    role?: string;
  }>;
  diffuser_system?: DiffuserSystem;
  batch_guides?: Record<string, BatchGuide>;
  sop_steps?: string[];
  fallbackComputed?: boolean;
}

interface AdminAssetItem {
  id: string;
  name: string;
  certificateId: string;
  username?: string;
  createdAt: string;
}

interface ScentWishItem {
  id: string;
  wishCode: string;
  promptText: string;
  expectedDirections: string[];
  budgetTier: string;
  contact: string;
  nearestPresetName?: string | null;
  createdAt: string;
}

type BatchSizeKey = '10ml' | '30ml' | '50ml';
const BATCH_SIZES: BatchSizeKey[] = ['10ml', '30ml', '50ml'];

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'PENDING', label: '待确认' },
  { id: 'CONFIRMED', label: '已通过' },
  { id: 'CANCELLED', label: '已取消' },
  { id: 'ALL', label: '全部' },
];

function fmt(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function AppAdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [stats, setStats] = useState<Stats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  /** 展开查看配方明细：存 certificateId → 明细。 */
  const [formulas, setFormulas] = useState<Record<string, FormulaDetail | 'loading' | 'error'>>({});
  /** 每个配方当前选中的瓶型（10ml / 30ml / 50ml）。 */
  const [batchSizeByCert, setBatchSizeByCert] = useState<Record<string, BatchSizeKey>>({});
  /** 作品下料单速查列表（便于无订单时也能直接核对任意作品的下料表与 SOP）。 */
  const [adminAssets, setAdminAssets] = useState<AdminAssetItem[]>([]);
  const [showAssetsLab, setShowAssetsLab] = useState(false);
  const [scentWishes, setScentWishes] = useState<ScentWishItem[]>([]);
  const [showWishPool, setShowWishPool] = useState(false);
  /** 发货表单：存 orderId → {carrier, tracking}。 */
  const [shipForm, setShipForm] = useState<Record<string, { carrier: string; tracking: string }>>({});

  const toggleFormula = async (certificateId: string) => {
    if (!certificateId) return;
    // 已加载过就折叠
    if (formulas[certificateId] && formulas[certificateId] !== 'loading') {
      setFormulas((f) => {
        const next = { ...f };
        delete next[certificateId];
        return next;
      });
      return;
    }
    setFormulas((f) => ({ ...f, [certificateId]: 'loading' }));
    try {
      const r = await fetch(
        `/api/admin/app-formula/${encodeURIComponent(certificateId)}`,
        { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '读取失败');
      setFormulas((f) => ({ ...f, [certificateId]: d as FormulaDetail }));
    } catch {
      setFormulas((f) => ({ ...f, [certificateId]: 'error' }));
    }
  };

  // 后台不走 AppShell，得自己把浅色主题挂到 body 上，
  // 否则会露出旧品牌页的深色底
  useEffect(() => {
    document.body.classList.add('adm-light', 'sf-light');
    return () => document.body.classList.remove('adm-light', 'sf-light');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/app-orders', { cache: 'no-store' });
      if (r.status === 401) { setAuthed(false); return; }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '读取失败');
      setStats(d.stats as Stats);
      setOrders((d.orders ?? []) as Order[]);
      setAuthed(true);
      setError('');
      // 同步拉取作品列表用于下料单速查（静默失败不阻塞订单页）
      fetch('/api/admin/app-assets', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((ad) => {
          if (ad && Array.isArray(ad.assets)) {
            setAdminAssets(ad.assets as AdminAssetItem[]);
          }
        })
        .catch(() => {});
      fetch('/api/admin/scent-wishes', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((wd) => {
          if (wd && Array.isArray(wd.wishes)) {
            setScentWishes(wd.wishes as ScentWishItem[]);
          }
        })
        .catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取失败');
    } finally {
      setLoading(false);
    }
  }, []);

  // 首次进来先问会话状态
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/admin/session', { cache: 'no-store' });
        const d = await r.json();
        setConfigured(Boolean(d.configured));
        if (d.authenticated) await load();
        else setAuthed(false);
      } catch {
        setAuthed(false);
      }
    })();
  }, [load]);

  const login = async () => {
    setBusy('login'); setError('');
    try {
      const r = await fetch('/api/admin/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || '密码不对');
      setPassword('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '登录失败');
    } finally { setBusy(''); }
  };

  const logout = async () => {
    await fetch('/api/admin/session', { method: 'DELETE' });
    setAuthed(false);
    setOrders([]);
    setStats(null);
  };

  /**
   * 后台的收款确认已**移除**。
   *
   * 客户要求：支付走支付宝后不再需要人工确认收款，后台改成「查看配方」。
   * 订单状态由支付宝异步通知驱动写入 —— 人工改反而会造成账实不符。
   * 需要人工介入时（例如退款），走支付宝商户后台，不在这里点。
   */

  /** 更新实物单的发货阶段。发货必须带快递单号。 */
  const setShipping = async (
    order: Order,
    stage: 'MAKING' | 'SHIPPED' | 'DONE',
    extra: { carrier?: string; trackingNumber?: string; shippingNote?: string } = {},
  ) => {
    setBusy(order.id); setError(''); setNotice('');
    try {
      const r = await fetch(
        `/api/admin/app-orders/${encodeURIComponent(order.id)}/shipping`,
        {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage, ...extra }),
        });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '操作失败');
      const label = { MAKING: '已开始制作', SHIPPED: '已标记发货', DONE: '已完成' }[stage];
      setNotice(`${order.orderNumber} ${label}`);
      await load();
      window.setTimeout(() => setNotice(''), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally { setBusy(''); }
  };

  // ── 登录页 ──
  if (authed === false) {
    return (
      <div className="adm-login">
        <div className="adm-login__box">
          <Sparkles size={22} className="adm-login__icon" />
          <h1>客服后台</h1>
          <p>处理订单、确认收款</p>

          {!configured && (
            <p className="adm-error">服务器还没配管理密码，请联系技术。</p>
          )}

          <form onSubmit={(e) => { e.preventDefault(); void login(); }}>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="管理密码"
              autoComplete="current-password"
              autoFocus
            />
            {error && <p className="adm-error">{error}</p>}
            <button type="submit" className="adm-btn adm-btn--primary" disabled={busy === 'login' || !password}>
              {busy === 'login' && <Loader2 size={16} className="spin" />}
              登录
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── 加载中 ──
  if (authed === null) {
    return (
      <div className="adm-login">
        <div className="adm-login__box">
          <Loader2 size={22} className="spin adm-login__icon" />
          <p>读取中…</p>
        </div>
      </div>
    );
  }

  const shown = filter === 'ALL'
    ? orders
    : orders.filter((o) => o.status === filter);

  return (
    <div className="adm">
      <header className="adm-bar">
        <div>
          <h1>客服后台</h1>
          <span>{stats ? `待确认 ${stats.pending}` : ''}</span>
        </div>
        <div className="adm-bar__actions">
          <button type="button" onClick={() => void load()} aria-label="刷新" disabled={loading}>
            <RefreshCw size={17} className={loading ? 'spin' : ''} />
          </button>
          <button type="button" onClick={() => void logout()} aria-label="退出">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <div className="adm-body">
        {/* 快捷入口：问卷 + 作品下料单速查 */}
        <div className="adm-quick" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/admin/survey" className="adm-survey-link">
            <ClipboardList size={15} /> 调查问卷回答
          </Link>
          <button
            type="button"
            className="adm-survey-link"
            onClick={() => setShowAssetsLab((v) => !v)}
          >
            <FlaskConical size={15} />
            {showAssetsLab ? '收起作品下料单速查' : `作品下料单速查（${adminAssets.length}）`}
          </button>
          <button
            type="button"
            className="adm-survey-link"
            onClick={() => setShowWishPool((v) => !v)}
          >
            <Sparkles size={15} />
            {showWishPool ? '收起新香许愿池' : `新香许愿池（${scentWishes.length}）`}
          </button>
        </div>

        {showWishPool && (
          <section className="adm-lab-panel">
            <div className="adm-lab-panel__head">
              <strong>新香许愿池（暂无对应成品香的顾客真实需求）</strong>
              <small>按时间倒序展示，便于团队优先研发/采购下一批新香型</small>
            </div>
            {scentWishes.length === 0 ? (
              <p className="adm-empty" style={{ margin: '12px 0' }}>暂无顾客许愿记录</p>
            ) : (
              <ul className="adm-lab-list">
                {scentWishes.map((w) => (
                  <li key={w.id} className="adm-lab-item">
                    <div className="adm-lab-item__row">
                      <div>
                        <strong className="font-mono">{w.wishCode}</strong>
                        <small style={{ marginLeft: 8, color: '#68706A' }}>{fmt(w.createdAt)}</small>
                      </div>
                      {w.budgetTier && <span className="adm-batch-fallback-tag">{w.budgetTier}</span>}
                    </div>
                    <p style={{ margin: '6px 0 4px', fontSize: 13.5, color: '#18362B', fontWeight: 500 }}>
                      “{w.promptText}”
                    </p>
                    <p style={{ margin: 0, fontSize: 12, color: '#4A544E' }}>
                      方向：{w.expectedDirections?.length ? w.expectedDirections.join(' · ') : '未选'}
                      {w.contact ? ` ｜ 通知：${w.contact}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {showAssetsLab && (
          <section className="adm-lab-panel">
            <div className="adm-lab-panel__head">
              <strong>线下无火香薰下料单速查（10ml / 30ml / 50ml + 5 步 SOP）</strong>
              <small>仅供调香师与客服内部核料使用，普通用户端严格不可见</small>
            </div>
            {adminAssets.length === 0 ? (
              <p className="adm-empty" style={{ margin: '12px 0' }}>暂无已生成作品</p>
            ) : (
              <ul className="adm-lab-list">
                {adminAssets.slice(0, 20).map((asset) => {
                  const certId = asset.certificateId;
                  const f = certId ? formulas[certId] : undefined;
                  return (
                    <li key={asset.id} className="adm-lab-item">
                      <div className="adm-lab-item__row">
                        <div>
                          <strong>{asset.name}</strong>
                          <small className="font-mono" style={{ marginLeft: 8 }}>{certId}</small>
                        </div>
                        {certId && (
                          <button
                            type="button"
                            className="adm-formula__toggle"
                            onClick={() => void toggleFormula(certId)}
                          >
                            <FlaskConical size={13} />
                            {f && f !== 'loading' ? '收起下料单' : '展开下料单'}
                          </button>
                        )}
                      </div>
                      {certId && f === 'loading' && (
                        <p className="adm-formula__state"><Loader2 size={13} className="spin" /> 读取中…</p>
                      )}
                      {certId && f === 'error' && (
                        <p className="adm-formula__state adm-formula__state--err">未找到该作品的封存配方记录</p>
                      )}
                      {certId && f && typeof f !== 'string' && (
                        <FormulaBatchPanel
                          formula={f}
                          activeSize={batchSizeByCert[certId] ?? '30ml'}
                          onChangeSize={(s) => setBatchSizeByCert((prev) => ({ ...prev, [certId]: s }))}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* 统计 */}
        {stats && (
          <section className="adm-stats">
            <div>
              <Clock size={15} />
              <strong>{stats.pending}</strong>
              <span>待确认</span>
            </div>
            <div>
              <Check size={15} />
              <strong>{stats.confirmed}</strong>
              <span>已通过</span>
            </div>
            <div>
              <CircleDollarSign size={15} />
              <strong>¥{(stats.revenueCents / 100).toFixed(0)}</strong>
              <span>已收</span>
            </div>
          </section>
        )}

        {/* 筛选 */}
        <nav className="adm-filters">
          {FILTERS.map((f) => {
            const n = f.id === 'ALL'
              ? orders.length
              : orders.filter((o) => o.status === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                className={filter === f.id ? 'is-on' : ''}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                {n > 0 && <em>{n}</em>}
              </button>
            );
          })}
        </nav>

        {notice && <p className="adm-notice">{notice}</p>}
        {error && <p className="adm-error">{error}</p>}

        {/* 订单 */}
        {shown.length === 0 ? (
          <p className="adm-empty">
            {filter === 'PENDING' ? '没有待确认的订单' : '这里还没有订单'}
          </p>
        ) : (
          <ul className="adm-orders">
            {shown.map((o) => (
              <li key={o.id} className={`adm-order adm-order--${o.status.toLowerCase()}`}>
                <div className="adm-order__top">
                  <span className={`adm-tag adm-tag--${o.kind === 'TOPUP' ? 'topup' : 'formula'}`}>
                    {o.kind === 'TOPUP'
                      ? <><Wallet size={11} /> 充值</>
                      : <><ShoppingBag size={11} /> 配方</>}
                  </span>
                  <strong className="font-mono">{o.orderNumber}</strong>
                  <em>{fmt(o.createdAt)}</em>
                </div>

                <div className="adm-order__amount">
                  ¥{o.amount}
                  <span className={`adm-status adm-status--${o.status.toLowerCase()}`}>
                    {o.statusLabel}
                  </span>
                </div>

                {/* 用户 */}
                <p className="adm-order__user">
                  {o.username} <small>{o.uid}</small>
                </p>

                {/* 用户说了什么 —— 客服核对用 */}
                {o.sourceText && (
                  <p className="adm-order__src">{o.sourceText}</p>
                )}

                {/* 名字候选，客服可选一个 */}
                {o.nameCandidates && o.nameCandidates.length > 0 && (
                  <p className="adm-order__names">
                    名字：{o.nameCandidates.slice(0, 3).join(' / ')}
                  </p>
                )}

                {o.certificateId && (
                  <p className="adm-order__cert font-mono">编号 {o.certificateId}</p>
                )}

                {/* 配方明细 —— 客服照这个下料做香水 */}
                {o.kind === 'FORMULA' && o.certificateId && (
                  <div className="adm-formula">
                    <button
                      type="button"
                      className="adm-formula__toggle"
                      onClick={() => void toggleFormula(o.certificateId!)}
                    >
                      <FlaskConical size={14} />
                      {formulas[o.certificateId] && formulas[o.certificateId] !== 'loading'
                        ? '收起配方'
                        : '查看配方（下料用）'}
                    </button>

                    {formulas[o.certificateId] === 'loading' && (
                      <p className="adm-formula__state">
                        <Loader2 size={13} className="spin" /> 读取中…
                      </p>
                    )}
                    {formulas[o.certificateId] === 'error' && (
                      <p className="adm-formula__state adm-formula__state--err">
                        没有这份配方的记录（可能是接入前下的单）
                      </p>
                    )}
                    {(() => {
                      const f = formulas[o.certificateId];
                      if (!f || typeof f === 'string') return null;
                      return (
                        <FormulaBatchPanel
                          formula={f}
                          activeSize={batchSizeByCert[o.certificateId] ?? '30ml'}
                          onChangeSize={(s) => setBatchSizeByCert((prev) => ({ ...prev, [o.certificateId!]: s }))}
                        />
                      );
                    })()}
                  </div>
                )}

                {/* 实物单：收货信息 + 发货操作 */}
                {o.kind === 'PERFUME' && (
                  <div className="adm-ship">
                    {/* 收货信息 —— 发货就靠这个 */}
                    {o.shipping && (
                      <div className="adm-ship__addr">
                        <span className="adm-ship__label">寄到</span>
                        <p className="adm-ship__who">
                          {o.shipping.receiver}　{o.shipping.phone}
                        </p>
                        <p className="adm-ship__detail">{o.shipping.detail}</p>
                      </div>
                    )}

                    {o.specLabel && (
                      <p className="adm-ship__spec">规格：{o.specLabel}</p>
                    )}

                    {/* 只有收款后才给发货操作 */}
                    {o.status === 'CONFIRMED' && (
                      <div className="adm-ship__flow">
                        <div className="adm-ship__stage">
                          当前阶段：<strong>{o.shippingLabel ?? '待制作'}</strong>
                        </div>

                        {o.shippingStage === 'AWAITING' && (
                          <button
                            type="button"
                            className="adm-btn adm-btn--primary"
                            disabled={busy === o.id}
                            onClick={() => void setShipping(o, 'MAKING')}
                          >
                            {busy === o.id ? <Loader2 size={14} className="spin" /> : null}
                            开始制作
                          </button>
                        )}

                        {o.shippingStage === 'MAKING' && (
                          <>
                            <div className="adm-ship__row">
                              <input
                                placeholder="快递公司，如 顺丰"
                                value={shipForm[o.id]?.carrier ?? ''}
                                onChange={(e) => setShipForm((f) => ({
                                  ...f, [o.id]: { carrier: e.target.value, tracking: f[o.id]?.tracking ?? '' },
                                }))}
                                maxLength={40}
                              />
                              <input
                                placeholder="快递单号"
                                value={shipForm[o.id]?.tracking ?? ''}
                                onChange={(e) => setShipForm((f) => ({
                                  ...f, [o.id]: { carrier: f[o.id]?.carrier ?? '', tracking: e.target.value },
                                }))}
                                maxLength={80}
                              />
                            </div>
                            <button
                              type="button"
                              className="adm-btn adm-btn--primary"
                              disabled={busy === o.id}
                              onClick={() => void setShipping(o, 'SHIPPED', {
                                carrier: shipForm[o.id]?.carrier ?? '',
                                trackingNumber: shipForm[o.id]?.tracking ?? '',
                              })}
                            >
                              {busy === o.id ? <Loader2 size={14} className="spin" /> : <Truck size={14} />}
                              标记已发货
                            </button>
                          </>
                        )}

                        {o.shippingStage === 'SHIPPED' && (
                          <>
                            <p className="adm-ship__tracking">
                              {o.carrier} <code>{o.trackingNumber}</code>
                            </p>
                            <button
                              type="button"
                              className="adm-btn adm-btn--ghost"
                              disabled={busy === o.id}
                              onClick={() => void setShipping(o, 'DONE')}
                            >
                              <Check size={14} /> 标记完成
                            </button>
                          </>
                        )}

                        {o.shippingStage === 'DONE' && (
                          <p className="adm-ship__tracking">
                            {o.carrier} <code>{o.trackingNumber}</code>　已完成
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="adm-order__actions">
                  {/*
                    只读：不再有「通过 / 取消」。
                    付款状态由支付宝异步通知写入，人工改会和真实账目不一致。
                  */}
                  <span className="adm-order__done">
                    {o.status === 'PENDING' ? '待付款 · 等支付宝回调'
                      : o.status === 'CONFIRMED'
                        ? (o.kind === 'PERFUME'
                          ? `已付款 · ${o.shippingLabel ?? '待制作'}`
                          : '已付款')
                        : '已取消'}
                    {o.confirmedAt ? ` · ${fmt(o.confirmedAt)}` : ''}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * 无火香薰下料单面板：支持切换 10ml / 30ml / 50ml 瓶型查看精确克重与滴数 + 5 步 SOP。
 */
function FormulaBatchPanel({
  formula,
  activeSize,
  onChangeSize,
}: {
  formula: FormulaDetail;
  activeSize: BatchSizeKey;
  onChangeSize: (size: BatchSizeKey) => void;
}) {
  const guide = formula.batch_guides?.[activeSize];
  const system = formula.diffuser_system;
  const sopSteps = formula.sop_steps ?? [];

  return (
    <div className="adm-formula__body adm-batch-panel">
      {formula.preset_match && (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(24, 54, 43, 0.08)',
            border: '1px solid rgba(200, 164, 93, 0.45)',
            color: '#18362B',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          命中预制香型：[{formula.preset_match.preset_id}] {formula.preset_match.name}
          （{formula.preset_match.tier === 'value_pick' ? '高性价比推荐' : '高奢典藏'} · 参考价 {formula.preset_match.starting_price_text}）
        </div>
      )}
      <div className="adm-batch-head">
        <div className="adm-batch-tabs" role="tablist" aria-label="无火香薰瓶型规格">
          {BATCH_SIZES.map((sz) => (
            <button
              key={sz}
              type="button"
              role="tab"
              aria-selected={activeSize === sz}
              className={activeSize === sz ? 'is-on' : ''}
              onClick={() => onChangeSize(sz)}
            >
              {sz}
            </button>
          ))}
        </div>
        {formula.fallbackComputed && (
          <span className="adm-batch-fallback-tag">兜底换算（15%香精 / 0.03g/滴）</span>
        )}
      </div>

      {guide && (
        <div className="adm-batch-summary">
          <div><span>瓶型总量</span><strong>{guide.total_weight_g.toFixed(2)} g</strong></div>
          <div><span>香精浓缩液</span><strong>{guide.concentrate_weight_g.toFixed(2)} g</strong></div>
          <div><span>扩香基液</span><strong>{guide.carrier_weight_g.toFixed(2)} g</strong></div>
          <div><span>香基总滴数</span><strong>{guide.total_drops} 滴</strong></div>
        </div>
      )}

      {system?.carrier_name && (
        <p className="adm-batch-carrier">
          扩香体系：{system.carrier_name}
          {system.concentrate_ratio_pct != null && system.carrier_ratio_pct != null
            ? `（香精 ${system.concentrate_ratio_pct}% + 基液 ${system.carrier_ratio_pct}%）`
            : ''}
        </p>
      )}

      {guide ? (
        <div className="adm-batch-table-wrap">
          <table className="adm-batch-table">
            <thead>
              <tr>
                <th>香基原料</th>
                <th>占比</th>
                <th>克重 (g)</th>
                <th>滴数</th>
              </tr>
            </thead>
            <tbody>
              {guide.ingredients.map((item) => (
                <tr key={item.material_id}>
                  <td>
                    <strong>{item.name}</strong>
                    <code className="adm-formula__id" style={{ marginLeft: 6 }}>{item.material_id}</code>
                    {item.role && <em style={{ marginLeft: 6 }}>{item.role}</em>}
                  </td>
                  <td className="font-mono">{Number(item.percentage).toFixed(2)}%</td>
                  <td className="font-mono"><strong>{Number(item.weight_g).toFixed(3)} g</strong></td>
                  <td className="font-mono">{item.drops} 滴</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ol className="adm-formula__list">
          {formula.ingredients.map((ing) => (
            <li key={ing.materialId}>
              <span className="adm-formula__pct">{Number(ing.percentage).toFixed(3)}%</span>
              <span className="adm-formula__name">{ing.name}</span>
              <code className="adm-formula__id">{ing.materialId}</code>
              {ing.role && <em>{ing.role}</em>}
            </li>
          ))}
        </ol>
      )}

      <p className="adm-formula__total">
        共 {formula.materialCount} 种香基 · 合计 {formula.totalPercentage.toFixed(3)}%
      </p>

      {formula.designIntent && (
        <p className="adm-formula__intent">设计意图：{formula.designIntent}</p>
      )}

      {sopSteps.length > 0 && (
        <div className="adm-sop">
          <h4>标准化调配流程（SOP）</h4>
          <ol>
            {sopSteps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
