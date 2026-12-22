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
  Check, CircleDollarSign, ClipboardList, Clock, Copy, Download, ExternalLink, Eye,
  FlaskConical, Loader2, LogOut, Package, RefreshCw, Truck,
  ShoppingBag, Sparkles, User, Wallet, X,
} from 'lucide-react';
import {
  cardBackground, downloadScentShareCard,
  renderScentShareCardDataUrl,
  type ShareCardPayload,
} from '../lib/share-card';

interface Stats {
  total: number;
  pending: number;
  confirmed: number;
  cancelled: number;
  revenueCents: number;
}

interface CustomerViewData {
  assetId?: string | null;
  sourceText?: string | null;
  name?: string | null;
  scentFamily?: string | null;
  cardTone?: string;
  themeColor?: string | null;
  tagline?: string | null;
  quote?: string | null;
  story?: string | null;
  empathyText?: string | null;
  interpretation?: string | null;
  notes?: { top?: string; heart?: string; base?: string } | null;
  keywords?: string[];
  dateText?: string | null;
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
  customerView?: CustomerViewData | null;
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

interface AdminPresetFormula {
  preset_id: string;
  name: string;
  tier: string;
  badge: string;
  scent_family: string;
  starting_price_text: string;
  price_tiers: Record<string, number>;
  sealed_formula?: {
    total_percentage: number;
    ingredients: Array<{
      material_id: string;
      name: string;
      supplier?: string;
      percentage: number;
    }>;
    batch_guides?: Record<string, {
      volume_ml: number;
      concentrate_weight_g: number;
      carrier_weight_g: number;
      total_drops: number;
      ingredients: Array<{
        material_id: string;
        name: string;
        supplier?: string;
        percentage: number;
        weight_g: number;
        drops: number;
      }>;
    }>;
    sop_steps?: string[];
  };
}

interface RealMaterialItem {
  material_id: string;
  name: string;
  supplier: string;
  type: string;
  bottle_volume_ml: number;
  initial_stock_ml: number;
  unit_price_cny: number;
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
  /** 展开查看客户完整视角：存 orderId → boolean。 */
  const [customerOpen, setCustomerOpen] = useState<Record<string, boolean>>({});
  const [copiedSrcId, setCopiedSrcId] = useState<string | null>(null);
  const [previewCard, setPreviewCard] = useState<{ title: string; dataUrl: string; payload: ShareCardPayload } | null>(null);

  const buildOrderSharePayload = (o: Order): ShareCardPayload => {
    const cv = o.customerView;
    const d = o.createdAt ? new Date(o.createdAt) : new Date();
    const fallbackDate = Number.isNaN(d.getTime())
      ? ''
      : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    return {
      name: cv?.name || o.nameCandidates?.[0] || '专属定制香',
      certificateId: o.certificateId || undefined,
      scentFamily: cv?.scentFamily || undefined,
      cardTone: cv?.cardTone,
      themeColor: cv?.themeColor || undefined,
      tagline: cv?.tagline || o.tagline || undefined,
      quote: cv?.quote || (o.sourceText ? o.sourceText.slice(0, 42) : undefined),
      empathyText: cv?.empathyText || cv?.story || o.tagline || '属于此刻的专属气味记忆。',
      interpretation: cv?.interpretation || undefined,
      notes: cv?.notes || undefined,
      keywords: cv?.keywords || [],
      dateText: cv?.dateText || fallbackDate,
    };
  };

  const copyCustomerSource = async (o: Order) => {
    const text = o.customerView?.sourceText || o.sourceText || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch { /* ignore clipboard fallback */ }
    setCopiedSrcId(o.id);
    window.setTimeout(() => setCopiedSrcId((cur) => (cur === o.id ? null : cur)), 2000);
  };

  const openOrderCardPreview = (o: Order) => {
    try {
      const payload = buildOrderSharePayload(o);
      const dataUrl = renderScentShareCardDataUrl(payload);
      setPreviewCard({ title: payload.name, dataUrl, payload });
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成香卡预览失败');
    }
  };

  /** 展开查看配方明细：存 certificateId → 明细。 */
  const [formulas, setFormulas] = useState<Record<string, FormulaDetail | 'loading' | 'error'>>({});
  /** 每个配方当前选中的瓶型（10ml / 30ml / 50ml）。 */
  const [batchSizeByCert, setBatchSizeByCert] = useState<Record<string, BatchSizeKey>>({});
  /** 作品下料单速查列表（便于无订单时也能直接核对任意作品的下料表与 SOP）。 */
  const [adminAssets, setAdminAssets] = useState<AdminAssetItem[]>([]);
  const [showAssetsLab, setShowAssetsLab] = useState(false);
  const [scentWishes, setScentWishes] = useState<ScentWishItem[]>([]);
  const [showWishPool, setShowWishPool] = useState(false);
  const [adminPresets, setAdminPresets] = useState<AdminPresetFormula[]>([]);
  const [realMaterials, setRealMaterials] = useState<RealMaterialItem[]>([]);
  const [showPresetSop, setShowPresetSop] = useState(false);
  const [sopSubTab, setSopSubTab] = useState<'presets' | 'materials'>('presets');
  const [sopBatchSize, setSopBatchSize] = useState<'10ml' | '30ml' | '50ml'>('10ml');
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
      fetch('/api/admin/preset-library', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((pd) => {
          if (pd && Array.isArray(pd.presets)) {
            setAdminPresets(pd.presets as AdminPresetFormula[]);
          }
          if (pd && Array.isArray(pd.materials)) {
            setRealMaterials(pd.materials as RealMaterialItem[]);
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
        <TeamCreators />
        <CreationCodes />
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
          <button
            type="button"
            className="adm-survey-link"
            onClick={() => setShowPresetSop((v) => !v)}
          >
            <Package size={15} />
            {showPresetSop ? '收起调香台 SOP & 原料库' : `调香台 SOP & 原料库（${adminPresets.length}香 / ${realMaterials.length}瓶）`}
          </button>
        </div>

        {showPresetSop && (
          <section className="adm-lab-panel" style={{ marginBottom: 14 }}>
            <div className="adm-lab-panel__head" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <strong>调香台真实配方 SOP 与采购原料库（仅后台可见）</strong>
                <small style={{ display: 'block' }}>
                  统一 15% 精油 + 85% 挥发液（MMB/DPM），0.03g/滴 · 10ml=1.50g(50滴) / 30ml=4.50g(150滴) / 50ml=7.50g(250滴)
                </small>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="adm-survey-link"
                  style={{ background: sopSubTab === 'presets' ? '#18362B' : undefined, color: sopSubTab === 'presets' ? '#FFF' : undefined }}
                  onClick={() => setSopSubTab('presets')}
                >
                  18 支成品香 SOP
                </button>
                <button
                  type="button"
                  className="adm-survey-link"
                  style={{ background: sopSubTab === 'materials' ? '#18362B' : undefined, color: sopSubTab === 'materials' ? '#FFF' : undefined }}
                  onClick={() => setSopSubTab('materials')}
                >
                  31 瓶真实采购原料
                </button>
                {sopSubTab === 'presets' && (['10ml', '30ml', '50ml'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className="adm-survey-link"
                    style={{
                      padding: '4px 10px',
                      background: sopBatchSize === sz ? '#8B6914' : undefined,
                      color: sopBatchSize === sz ? '#FFF' : undefined,
                    }}
                    onClick={() => setSopBatchSize(sz)}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {sopSubTab === 'presets' ? (
              <ul className="adm-lab-list">
                {adminPresets.map((p) => {
                  const guide = p.sealed_formula?.batch_guides?.[sopBatchSize];
                  return (
                    <li key={p.preset_id} className="adm-lab-item">
                      <div className="adm-lab-item__row">
                        <div>
                          <strong className="font-mono">{p.preset_id}</strong>
                          <strong style={{ marginLeft: 8 }}>{p.name}</strong>
                          <small style={{ marginLeft: 8, color: '#68706A' }}>
                            {p.scent_family} · {p.starting_price_text}
                          </small>
                        </div>
                        <span className="adm-batch-fallback-tag">
                          {sopBatchSize}：精油 {guide?.concentrate_weight_g ?? 0}g（{guide?.total_drops ?? 0}滴）+ 挥发液 {guide?.carrier_weight_g ?? 0}g
                        </span>
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12.5, color: '#18362B', display: 'grid', gap: 3 }}>
                        {(guide?.ingredients ?? []).map((ing) => (
                          <div key={`${p.preset_id}-${ing.material_id}`}>
                            <span className="font-mono" style={{ color: '#68706A' }}>[{ing.material_id}]</span>{' '}
                            <strong>{ing.name}</strong>（{ing.supplier}）：{ing.percentage}% →{' '}
                            <strong>{ing.weight_g}g / {ing.drops} 滴</strong>
                          </div>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div style={{ overflowX: 'auto', marginTop: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #D8DFDA', textAlign: 'left', color: '#4A544E' }}>
                      <th style={{ padding: '6px 8px' }}>编号</th>
                      <th style={{ padding: '6px 8px' }}>原料名称</th>
                      <th style={{ padding: '6px 8px' }}>供应商</th>
                      <th style={{ padding: '6px 8px' }}>类型</th>
                      <th style={{ padding: '6px 8px' }}>初始库存</th>
                      <th style={{ padding: '6px 8px' }}>采购单价</th>
                    </tr>
                  </thead>
                  <tbody>
                    {realMaterials.map((m) => (
                      <tr key={m.material_id} style={{ borderBottom: '1px dashed #E5EAE7' }}>
                        <td className="font-mono" style={{ padding: '6px 8px' }}>{m.material_id}</td>
                        <td style={{ padding: '6px 8px', fontWeight: 600 }}>{m.name}</td>
                        <td style={{ padding: '6px 8px' }}>{m.supplier}</td>
                        <td style={{ padding: '6px 8px' }}>{m.type === 'essential_oil' ? '纯单方精油' : '成品香精'}</td>
                        <td style={{ padding: '6px 8px' }}>{m.initial_stock_ml} ml</td>
                        <td style={{ padding: '6px 8px' }}>¥{m.unit_price_cny.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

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
                  {o.kind === 'FORMULA' && <span style={{...cardBackground(buildOrderSharePayload(o)),display:'inline-block',width:32,height:18,borderRadius:5,verticalAlign:'middle',marginRight:8}} />}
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

                {/* 客户完整视角 / 定制资料 */}
                {(o.customerView || o.sourceText || o.kind !== 'TOPUP') && (
                  <div className="adm-formula" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="adm-formula__toggle"
                      onClick={() => setCustomerOpen((prev) => ({ ...prev, [o.id]: !prev[o.id] }))}
                    >
                      <User size={14} />
                      {customerOpen[o.id] ? '收起客户视角' : '查看客户视角 / 定制资料'}
                    </button>

                    {customerOpen[o.id] && (() => {
                      const cv = o.customerView;
                      const src = cv?.sourceText || o.sourceText;
                      const assetId = cv?.assetId || o.assetId;
                      return (
                        <div
                          style={{
                            marginTop: 8,
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: '#FAF8F3',
                            border: '1px solid rgba(31, 68, 50, 0.14)',
                            fontSize: 13,
                            lineHeight: 1.65,
                            color: '#2A2824',
                          }}
                        >
                          {src && (
                            <div style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '1px dashed rgba(31,68,50,0.14)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                <strong style={{ color: '#1F4432', fontSize: 12 }}>客户原始描述</strong>
                                <button
                                  type="button"
                                  className="adm-btn adm-btn--ghost"
                                  style={{ padding: '3px 8px', fontSize: 12 }}
                                  onClick={() => void copyCustomerSource(o)}
                                >
                                  <Copy size={12} /> {copiedSrcId === o.id ? '已复制' : '一键复制描述'}
                                </button>
                              </div>
                              <p style={{ margin: 0, color: '#4B473F', whiteSpace: 'pre-wrap' }}>{src}</p>
                            </div>
                          )}

                          <div style={{ display: 'grid', gap: 6 }}>
                            <div>
                              <strong style={{ color: '#1F4432' }}>作品名：</strong>
                              <span>{cv?.name || o.nameCandidates?.[0] || '待生成'}</span>
                              {cv?.scentFamily && (
                                <span
                                  style={{
                                    marginLeft: 8,
                                    padding: '1px 7px',
                                    borderRadius: 99,
                                    ...cardBackground(buildOrderSharePayload(o)),
                                    color: '#FAF7F0',
                                    fontSize: 11,
                                  }}
                                >
                                  {cv.scentFamily}
                                </span>
                              )}
                            </div>
                            {(cv?.tagline || o.tagline) && (
                              <div><strong style={{ color: '#1F4432' }}>主引文：</strong>{cv?.tagline || o.tagline}</div>
                            )}
                            {(cv?.empathyText || cv?.story) && (
                              <div><strong style={{ color: '#1F4432' }}>调香手记：</strong>{cv?.empathyText || cv?.story}</div>
                            )}
                            {cv?.interpretation && (
                              <div><strong style={{ color: '#1F4432' }}>适用场景：</strong>{cv.interpretation}</div>
                            )}
                            {cv?.notes && (cv.notes.top || cv.notes.heart || cv.notes.base) && (
                              <div>
                                <strong style={{ color: '#1F4432' }}>三阶香调：</strong>
                                前调 {cv.notes.top || '—'} · 中调 {cv.notes.heart || '—'} · 后调 {cv.notes.base || '—'}
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn--ghost"
                              onClick={() => openOrderCardPreview(o)}
                            >
                              <Eye size={13} /> 预览香卡
                            </button>
                            <button
                              type="button"
                              className="adm-btn adm-btn--primary"
                              onClick={() => downloadScentShareCard(buildOrderSharePayload(o))}
                            >
                              <Download size={13} /> 保存香卡 PNG
                            </button>
                            {assetId && (
                              <a
                                href={`/app/asset/${encodeURIComponent(assetId)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="adm-btn adm-btn--ghost"
                                style={{ textDecoration: 'none' }}
                              >
                                <ExternalLink size={13} /> 打开客户结果页
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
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

      {previewCard && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(15, 22, 18, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setPreviewCard(null)}
        >
          <div
            style={{
              background: '#FAF8F3',
              borderRadius: 16,
              padding: 16,
              maxWidth: 420,
              width: '100%',
              maxHeight: '92vh',
              overflow: 'auto',
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ color: '#1F4432', fontSize: 15 }}>气味香卡预览 · {previewCard.title}</strong>
              <button
                type="button"
                className="adm-btn adm-btn--ghost"
                style={{ padding: '4px 8px' }}
                onClick={() => setPreviewCard(null)}
              >
                <X size={15} />
              </button>
            </div>
            <img
              src={previewCard.dataUrl}
              alt={previewCard.title}
              style={{ width: 'auto', maxWidth: '100%', maxHeight: 'calc(90dvh - 155px)', margin: '0 auto', objectFit: 'contain', borderRadius: 10, display: 'block' }}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="adm-btn adm-btn--primary"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => downloadScentShareCard(previewCard.payload)}
              >
                <Download size={14} /> 保存香卡 PNG
              </button>
              <button
                type="button"
                className="adm-btn adm-btn--ghost"
                onClick={() => setPreviewCard(null)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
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

function TeamCreators() {
  const [uid,setUid] = useState('');
  const [accounts,setAccounts] = useState<{uid:string;username:string}[]>([]);
  const [members,setMembers] = useState<{uid:string;username:string}[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const url='/api/admin/team-creators';
  async function update(target?:string, enabled=false) {
    if (target && !window.confirm((enabled ? '开通' : '撤销') + (accounts.find(a=>a.uid===target)?.username ?? '') + ' ' + target + ' 的数字创作免付资格？')) return;
    setBusy(true);
    setMessage('');
    try {
      if (target) {
        const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid:target,enabled})});
        if (!r.ok) throw Error((await r.json()).error || '保存失败');
        setUid('');
      }
      const r=await fetch(url,{cache:'no-store'});
      if (!r.ok) throw Error('读取名单失败，请重新登录');
      const data = await r.json();
      setMembers(data.members);
      setAccounts(data.accounts ?? []);
    } catch (e) { setMessage(e instanceof Error ? e.message : '网络异常，请刷新名单'); }
    finally { setBusy(false); }
  }
  useEffect(()=>{void update()},[]);
  return <details style={{marginBottom:16,padding:16,background:'#fff',borderRadius:14}}>
    <summary style={{cursor:'pointer'}}>团队创作免付 · {members.length} 人</summary>
    <p>仅本人新生成的数字作品免费，持续生效直至撤销。充值、市集和实物照常收费。</p>
    <form style={{display:'flex',gap:8,flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();void update(uid.trim().toUpperCase(),true)}}>
      <select aria-label="已有账号与 UID" style={{maxWidth:'100%',padding:8}} disabled={busy}
        value={accounts.some(a=>a.uid===uid) ? uid : ''} onChange={e=>setUid(e.target.value)}>
        <option value="">选择已有账号（{accounts.length}）</option>
        {accounts.map(a=><option key={a.uid} value={a.uid}>{a.username} · {a.uid}{members.some(m=>m.uid===a.uid) ? '（已开通）' : ''}</option>)}
      </select>
      <input aria-label="团队成员 UID" placeholder="SP-XXXXXX" required pattern="[sS][pP]-[a-zA-Z0-9]{6}" value={uid} onChange={e=>setUid(e.target.value)} />
      <button disabled={busy} className="adm-btn adm-btn--primary">开通免付</button>
      <button type="button" disabled={busy} className="adm-btn" onClick={()=>void update()}>刷新</button>
    </form>
    {message && <p role="alert">{message}</p>}
    {members.map(m=><p key={m.uid}>{m.username} · {m.uid} <button disabled={busy} className="adm-btn" onClick={()=>void update(m.uid)}>撤销</button></p>)}
  </details>;
}

type CodeRow = {id:string;suffix:string;issuedAt:string;usedAt?:string;revokedAt?:string;orderNumber?:string};
function CreationCodes(){
  const [rows,setRows]=useState<CodeRow[]>([]);
  const [issued,setIssued]=useState('');
  const [count,setCount]=useState(5);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function run(body?:{count:number}|{revoke:string}){
    if(busy)return;
    setBusy(true);setMessage('');
    const url='/api/admin/creation-codes';
    try{
      if(body){
        const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        const d=await r.json();
        if(!r.ok)throw Error(d.error || '操作失败');
        if(d.issued)setIssued(d.issued.join('\n'));
      }
      const r=await fetch(url,{cache:'no-store'});
      if(!r.ok)throw Error('无法读取调香码记录');
      setRows((await r.json()).codes);
    }catch(e){setMessage(e instanceof Error?e.message:'请刷新后重试')}
    finally{setBusy(false)}
  }
  return <details style={{padding:'16px 0'}} onToggle={e=>{if(e.currentTarget.open)void run()}}>
    <summary style={{cursor:'pointer'}}>一次性免费调香码</summary>
    <p>仅适用于新创作的数字作品，每个码可兑换一份。完整码只显示本次，请及时复制保存。</p>
    <label>生成数量 <input type="number" min="1" max="100" value={count || ''} onChange={e=>setCount(Number(e.target.value))} style={{width:76,padding:8}} /></label>
    <button type="button" className="app-btn app-btn--primary" disabled={busy || !!issued || count<1 || count>100 || !Number.isInteger(count)} onClick={()=>void run({count})}>生成调香码</button>
    {issued && <div>
      <textarea aria-label="本批调香码" readOnly rows={5} style={{width:'100%',fontFamily:'monospace'}} value={issued} onFocus={e=>e.target.select()}/>
      <button type="button" className="app-btn" onClick={async()=>{try{await navigator.clipboard.writeText(issued);setMessage('已复制整批，请每人分发一行')}catch{setMessage('请手动复制上方调香码')}}}>复制全部</button>
      <button type="button" className="app-btn" onClick={()=>{if(confirm('确认已保存？清除后无法再次查看完整码。'))setIssued('')}}>清除本批显示</button>
    </div>}
    <p role="status">{message}</p>
    <div style={{maxHeight:320,overflow:'auto'}}>
      {rows.map(c=><div key={c.id} style={{padding:'10px 0',borderBottom:'1px solid #8884'}}>
        尾号 {c.suffix} · {new Date(c.issuedAt).toLocaleString()} · {c.usedAt?'已使用 · '+c.orderNumber:c.revokedAt?'已作废':'未使用'}
        {!c.usedAt && !c.revokedAt && <button type="button" disabled={busy} className="app-btn" onClick={()=>{if(confirm('作废尾号 '+c.suffix+' 的调香码？'))void run({revoke:c.id})}}>作废</button>}
      </div>)}
    </div>
  </details>
}
