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

/** 配方明细 —— 客服照着这个下料。只从管理端接口取。 */
interface FormulaDetail {
  certificateId: string;
  displayCode: string;
  materialCount: number;
  totalPercentage: number;
  designIntent: string;
  ingredients: Array<{
    materialId: string;
    name: string;
    percentage: number;
    role?: string;
  }>;
}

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
        {/* 问卷入口 */}
        <div className="adm-quick">
          <Link to="/admin/survey" className="adm-survey-link">
            <ClipboardList size={15} /> 调查问卷回答
          </Link>
        </div>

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
                        <div className="adm-formula__body">
                          <ol className="adm-formula__list">
                            {f.ingredients.map((ing) => (
                              <li key={ing.materialId}>
                                <span className="adm-formula__pct">
                                  {Number(ing.percentage).toFixed(3)}%
                                </span>
                                <span className="adm-formula__name">{ing.name}</span>
                                <code className="adm-formula__id">{ing.materialId}</code>
                                {ing.role && <em>{ing.role}</em>}
                              </li>
                            ))}
                          </ol>
                          <p className="adm-formula__total">
                            共 {f.materialCount} 种 · 合计 {f.totalPercentage.toFixed(3)}%
                          </p>
                          {f.designIntent && (
                            <p className="adm-formula__intent">设计意图：{f.designIntent}</p>
                          )}
                        </div>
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
