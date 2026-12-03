import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Copy, KeyRound, LogOut, RefreshCw, ShieldCheck, Unlock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

type Status = 'PENDING_REVIEW' | 'EXPIRED' | 'RELEASED' | 'CANCELLED';
interface Formula { name: string; components: Array<{ material: string; ratio: number; role?: string }>; instructions: string; safetyNotice: string; }
interface Order { id: string; orderNumber: string; productName: string; amountText: string; status: Status; statusLabel: string; contactRaw: string; createdAt: string; expiresAt: string; releasedAt?: string; originalFormulaSnapshot: Formula & { formulaId: string; displayName: string; formulaName: string; formulaType: string; source: string; physicalValidation: boolean }; formulaSnapshot: Formula; deliveryCopy: string; }
interface Overview { note: string; stats: { total: number; pending: number; expired: number; released: number; cancelled: number }; orders: Order[]; }

const GROUPS: Array<{ id: 'all' | Status; label: string }> = [
  { id: 'all', label: '全部' }, { id: 'PENDING_REVIEW', label: '待核款' }, { id: 'EXPIRED', label: '已超时' }, { id: 'RELEASED', label: '已放行' }, { id: 'CANCELLED', label: '已取消' },
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
}
function ratio(value: number) { return `${Number(value).toFixed(Number(value) % 1 ? 2 : 0)}%`; }

export function AdminPage() {
  const navigate = useNavigate();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(false);
  const [password, setPassword] = useState('');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch('/api/admin/presale-overview', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '后台数据暂时无法读取');
      setOverview(data);
    } catch (reason: any) { setError(reason?.message || '后台数据暂时无法读取'); }
  }, []);

  const check = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/session', { cache: 'no-store' });
      const data = await response.json();
      setConfigured(Boolean(data.configured));
      setAuthenticated(Boolean(data.authenticated));
      if (data.authenticated) await load();
    } catch { setAuthenticated(false); }
  }, [load]);
  useEffect(() => { void check(); }, [check]);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const response = await fetch('/api/admin/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || '登录失败'); }
      setPassword(''); setAuthenticated(true); await load();
    } catch (reason: any) { setError(reason?.message || '登录失败'); }
  };

  const logout = async () => { await fetch('/api/admin/session', { method: 'DELETE' }); setAuthenticated(false); setOverview(null); };
  const release = async (order: Order) => {
    const warning = order.status === 'EXPIRED' ? '该订单已超时，仍要确认收到款项并放行吗？' : '确认已收到场外付款，并立即放行完整配方吗？';
    if (!window.confirm(warning)) return;
    setBusyId(order.id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/presale-orders/${encodeURIComponent(order.id)}/release`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operator: '管理员' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '订单放行失败');
      setNotice(`订单 ${order.orderNumber} 已放行，客户可立即通过订单查询页查看交付稿。`);
      await load();
    } catch (reason: any) { setError(reason?.message || '订单放行失败'); }
    finally { setBusyId(''); }
  };
  const resetPassword = async (order: Order) => {
    const next = window.prompt('输入新的 6–20 位字母数字密码；留空将生成一次性临时密码。');
    if (next === null) return;
    setBusyId(order.id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/presale-orders/${encodeURIComponent(order.id)}/reset-password`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next ? { password: next } : {}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '密码重置失败');
      const message = `订单密码已重置。请仅通过企业微信告知客户：${data.temporaryPassword}`;
      setNotice(message);
      await navigator.clipboard?.writeText(String(data.temporaryPassword || '')).catch(() => undefined);
      await load();
    } catch (reason: any) { setError(reason?.message || '密码重置失败'); }
    finally { setBusyId(''); }
  };
  const cancel = async (order: Order) => {
    if (!window.confirm('确认关闭这笔预售订单吗？关闭后客户将无法继续通过企业微信申请放行。')) return;
    setBusyId(order.id); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/admin/presale-orders/${encodeURIComponent(order.id)}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: '管理员关闭订单' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '订单关闭失败');
      setNotice(`订单 ${order.orderNumber} 已关闭。`);
      await load();
    } catch (reason: any) { setError(reason?.message || '订单关闭失败'); }
    finally { setBusyId(''); }
  };
  const copy = async (value: string, message: string) => {
    try { await navigator.clipboard.writeText(value); setNotice(message); } catch { setError('复制失败，请手动选择文本'); }
  };
  const visibleOrders = useMemo(() => overview?.orders.filter((order) => filter === 'all' || order.status === filter) || [], [overview, filter]);

  if (authenticated === null) return <main className="admin-page-v2"><div className="admin-loader"><RefreshCw size={20} className="spin" /></div></main>;
  if (!configured || !authenticated) return <main className="admin-page-v2 admin-page-v2--login"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回首页</button><section><ShieldCheck size={25} /><span>ADMINISTRATOR ONLY</span><h1>预售运营后台</h1>{configured ? <form onSubmit={login}><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="管理员密码" autoComplete="current-password" /><button className="atelier-action" type="submit">进入后台</button></form> : <p>请先在服务器安全环境中配置管理员密码与会话密钥。</p>}{error && <small className="intake-error">{error}</small>}</section></main>;

  return <main className="admin-page-v2 admin-presale">
    <header><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回首页</button><div><span>OPERATIONS / PRESALE</span><h1>配方放行</h1></div><button type="button" className="admin-icon-button" onClick={logout} title="退出后台"><LogOut size={17} /></button></header>
    {error && <p className="admin-message admin-message--error">{error}</p>}{notice && <p className="admin-message admin-message--success">{notice}</p>}
    {!overview ? <div className="admin-loader"><RefreshCw size={20} className="spin" /></div> : <>
      <section className="admin-stats-v2"><div><span>全部订单</span><strong>{overview.stats.total}</strong></div><div><span>待人工核款</span><strong>{overview.stats.pending}</strong></div><div><span>已超时</span><strong>{overview.stats.expired}</strong></div><div><span>已放行</span><strong>{overview.stats.released}</strong></div></section>
      <section className="admin-orders-v2"><div className="admin-orders-v2__head"><div><span>MANUAL RELEASE</span><h2>订单核款与交付</h2></div><button type="button" className="admin-icon-button" onClick={load} title="刷新订单"><RefreshCw size={16} /></button></div><p className="admin-ops-note">{overview.note}</p><div className="admin-order-filters">{GROUPS.map((group) => <button type="button" key={group.id} className={filter === group.id ? 'is-active' : ''} onClick={() => setFilter(group.id)}>{group.label}</button>)}</div>{visibleOrders.length ? visibleOrders.map((order) => <article key={order.id} className={`admin-presale-order admin-presale-order--${order.status.toLowerCase()}`}>
        <div className="admin-order__top"><div><span>{order.orderNumber}</span><h3>{order.productName}</h3><p>{order.amountText} · {order.contactRaw}</p></div><strong>{order.statusLabel}</strong></div>
        <div className="admin-presale-order__meta"><span>创建：{formatDate(order.createdAt)}</span><span>{order.status === 'RELEASED' && order.releasedAt ? `放行：${formatDate(order.releasedAt)}` : `有效期：${formatDate(order.expiresAt)}`}</span></div>
        <div className="admin-formula-preview"><div><div><span>原始配方档案</span><strong>{order.originalFormulaSnapshot.displayName || order.formulaSnapshot.name}</strong><small>{order.originalFormulaSnapshot.formulaName} · {order.originalFormulaSnapshot.formulaType} · {order.originalFormulaSnapshot.source}</small><small>物理验证：{order.originalFormulaSnapshot.physicalValidation ? '已验证' : '未验证'} · 原始安全备注：{order.originalFormulaSnapshot.safetyNotice}</small></div><button type="button" onClick={() => copy(order.deliveryCopy, '交付稿已复制。')}><Copy size={14} /> 复制交付稿</button></div><div className="admin-formula-preview__table">{order.originalFormulaSnapshot.components.map((item, index) => <p key={`${item.material}-${index}`}><strong>{item.material}</strong><span>{ratio(item.ratio)}</span><small>{item.role || '配方组成'}</small></p>)}</div><div className="admin-delivery-label">客户交付稿</div><p>{order.formulaSnapshot.instructions}</p><small>{order.formulaSnapshot.safetyNotice}</small></div>
        <div className="admin-order__actions"><em>{order.status === 'RELEASED' ? '客户已可站内查看交付稿' : order.status === 'CANCELLED' ? '订单已关闭' : '请在确认场外付款到账后操作'}</em>{order.status !== 'RELEASED' && order.status !== 'CANCELLED' && <button type="button" className="admin-release-button" disabled={busyId === order.id} onClick={() => release(order)}><Unlock size={15} /> {busyId === order.id ? '正在放行' : '核款并放行'}</button>}<button type="button" disabled={busyId === order.id} onClick={() => resetPassword(order)}><KeyRound size={14} /> 重置订单密码</button>{order.status !== 'RELEASED' && order.status !== 'CANCELLED' && <button type="button" className="admin-cancel-button" disabled={busyId === order.id} onClick={() => cancel(order)}>关闭订单</button>}{order.status === 'RELEASED' && <span className="admin-released"><CheckCircle2 size={15} /> 已放行</span>}</div>
      </article>) : <div className="admin-orders-v2__empty">当前分类没有订单</div>}</section>
    </>}
  </main>;
}
