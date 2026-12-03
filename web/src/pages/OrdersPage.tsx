import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, KeyRound, Loader2, LockKeyhole, Search, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

interface Certificate {
  certificateId: string;
  displayCode: string;
  formulaFingerprint: string;
  issuedAt: string;
  materialCount: number;
  inputType: string;
  feelingProfile: Array<{ label: string; high: string[]; low: string[]; intensity: number }>;
  structureSummary: Record<string, number>;
}

interface Order {
  orderNumber: string;
  productName: string;
  amountText: string;
  status: 'PENDING_REVIEW' | 'EXPIRED' | 'RELEASED' | 'CANCELLED';
  statusLabel: string;
  contact: string;
  createdAt: string;
  expiresAt: string;
  releasedAt?: string;
  paymentInstruction: string;
  enterpriseWechatPoster: string;
  certificate?: Certificate | null;
  certificateCopy?: string;
  disclosure?: { formulaDelivered: boolean; statement: string };
}

const STATUS_COPY: Record<Order['status'], string> = {
  PENDING_REVIEW: '订单已创建，正在等待人工核款与放行。请通过企业微信发送订单号完成付款沟通。',
  EXPIRED: '订单已超过 24 小时付款沟通期。如你已付款，请在企业微信中提供订单号，我们仍可人工核款并放行。',
  RELEASED: '核款完成。你的专属配方交付稿已解锁，可在本页复制保存。',
  CANCELLED: '该订单已关闭。如需继续，请重新完成一次气味分析并创建新订单。',
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function OrdersPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/presale/orders/session', { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      setOrder(data.order);
    }).catch(() => undefined);
  }, []);

  const lookup = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/presale/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '订单查询失败');
      setOrder(data.order);
      setPassword('');
    } catch (reason: any) {
      setError(reason?.message || '订单查询失败');
      setOrder(null);
    } finally {
      setBusy(false);
    }
  };

  const copyDelivery = async () => {
    if (!order?.certificateCopy) return;
    try {
      await navigator.clipboard.writeText(order.certificateCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('复制失败，请手动选择文本');
    }
  };

  return <main className="orders-page">
    <header className="orders-nav"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回首页</button><span>ORDER ARCHIVE</span></header>
    <section className="orders-hero"><span className="atelier-eyebrow"><i /> 订单查询</span><h1>找到你的<br /><em>气味交付。</em></h1><p>输入订单号或下单时填写的联系方式，并输入你设置的订单密码。凭据不会出现在网址中。</p></section>
    <section className="orders-layout">
      <form className="orders-form" onSubmit={lookup}>
        <div className="orders-form__title"><Search size={18} /><div><small>LOOK UP ORDER</small><h2>查询订单</h2></div></div>
        <label><span>订单号或联系方式</span><input value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="SP-20260827-XXXXXX / 邮箱 / 手机号" maxLength={160} autoComplete="username" required /></label>
        <label><span><KeyRound size={14} /> 订单密码</span><input value={password} onChange={(event) => setPassword(event.target.value)} type="password" placeholder="6–20 位字母或数字" minLength={6} maxLength={20} pattern="[A-Za-z0-9]{6,20}" autoComplete="current-password" required /></label>
        {error && <p className="orders-error">{error}</p>}
        <button type="submit" className="atelier-action" disabled={busy}>{busy ? <>正在验证 <Loader2 size={17} className="spin" /></> : <>查询订单 <ArrowRight size={17} /></>}</button>
        <p><LockKeyhole size={14} /> 密码只用于验证，服务端不会保存明文。连续查询失败会临时限制尝试次数。</p>
      </form>
      <aside className="orders-side"><div className="orders-side__line" /><span>NEED HELP?</span><h2>付款与放行<br />都在企业微信。</h2><p>创建订单后，请扫码添加企业微信并发送订单号。人工核款后，订单会由待核款变为已放行。</p><Link to="/passive">重新开始调香 <ArrowRight size={16} /></Link></aside>
    </section>
    {order && <section className={`order-detail order-detail--${order.status.toLowerCase()}`}>
      <div className="order-detail__head"><div><span>YOUR ORDER</span><h2>{order.orderNumber}</h2><p>{order.productName} · {order.amountText} · 联系方式 {order.contact}</p></div><strong>{order.statusLabel}</strong></div>
      <div className="order-detail__timeline"><div><span>创建时间</span><strong>{formatDate(order.createdAt)}</strong></div><div><span>{order.status === 'RELEASED' ? '放行时间' : '付款沟通期至'}</span><strong>{formatDate(order.status === 'RELEASED' && order.releasedAt ? order.releasedAt : order.expiresAt)}</strong></div></div>
      <p className="order-detail__status"><ShieldCheck size={17} /> {STATUS_COPY[order.status]}</p>
      {order.status !== 'RELEASED' && order.status !== 'CANCELLED' && <div className="order-detail__wechat"><img src={order.enterpriseWechatPoster || '/brand/enterprise-wechat-poster.jpg'} alt="企业微信二维码海报" /><div><span>场外人工付款</span><strong>扫码添加企业微信</strong><p>发送订单号：{order.orderNumber}</p></div></div>}
      {order.status === 'RELEASED' && order.certificate && <div className="order-cert">
        <div className="order-cert__title">
          <div>
            <span>SCENT CERTIFICATE / 气味凭证</span>
            <h3>{order.certificate.displayCode}</h3>
          </div>
          <button type="button" onClick={copyDelivery}>
            <Copy size={16} /> {copied ? '已复制凭证' : '复制凭证'}
          </button>
        </div>
        <dl className="order-cert__meta">
          <div><dt>凭证编号</dt><dd>{order.certificate.certificateId}</dd></div>
          <div><dt>配方指纹</dt><dd>{order.certificate.formulaFingerprint}</dd></div>
          <div><dt>签发时间</dt><dd>{formatDate(order.certificate.issuedAt)}</dd></div>
          <div><dt>原料数量</dt><dd>{order.certificate.materialCount} 种</dd></div>
        </dl>
        <div className="order-cert__profile">
          {order.certificate.feelingProfile.map((group) => (
            <div key={group.label}>
              <span>{group.label}</span>
              {group.high.length
                ? <strong>{group.high.join(' · ')}</strong>
                : <em>未突出</em>}
            </div>
          ))}
        </div>
        <div className="order-cert__sealed">
          <LockKeyhole size={15} />
          <p>{order.disclosure?.statement || '配方内容不随订单交付。你拥有的是这份气味的凭证与编号。'}</p>
        </div>
        {order.certificateCopy && <pre aria-label="可复制的凭证">{order.certificateCopy}</pre>}
      </div>}
    </section>}
    <footer className="orders-footer"><span>阳光调香师 · 专属配方预售</span><Link to="/">去调香</Link></footer>
  </main>;
}
