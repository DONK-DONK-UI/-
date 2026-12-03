import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Copy, KeyRound, Loader2, Mail, MessageCircle, ShieldCheck, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

interface Recommendation { id: string; name: string; productLabel: string; summary: string; }
interface Order { orderNumber: string; productName: string; amountText: string; status: string; statusLabel: string; contact: string; expiresAt: string; createdAt: string; paymentInstruction: string; enterpriseWechatPoster: string; }
interface CertLookup { certificateId: string; displayCode: string; inputText: string; materialCount: number; }

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function PaymentPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const recommendationId = params.get('recommendation_id');
  const certificateId = params.get('certificate_id') || recommendationId || '';
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [certificate, setCertificate] = useState<CertLookup | null>(null);
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [showWechatModal, setShowWechatModal] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!recommendationId) return;
    // 先按凭证编号取；取不到再退回旧的档案接口
    fetch(`/api/engine/certificate/${encodeURIComponent(recommendationId)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('not-a-certificate');
        const data = await response.json();
        setCertificate(data.certificate);
      })
      .catch(() => {
        fetch(`/api/scent/recommendations/${encodeURIComponent(recommendationId)}`, { cache: 'no-store' })
          .then(async (response) => {
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || '气味档案暂时无法读取');
            setRecommendation(data.recommendation);
          })
          .catch((reason) => setError(reason?.message || '气味档案暂时无法读取'));
      });
  }, [recommendationId]);

  useEffect(() => {
    if (!showWechatModal) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowWechatModal(false);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showWechatModal]);

  const continueToPassword = () => {
    const normalizedContact = contact.trim().replace(/[\s-]/g, '').toLowerCase();
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedContact);
    const validPhone = /^(?:\+?86)?1\d{10}$/.test(normalizedContact);
    if (!validEmail && !validPhone) {
      setError('请填写有效的邮箱或手机号');
      return;
    }
    setError('');
    setStep(2);
    window.requestAnimationFrame(() => passwordInputRef.current?.focus({ preventScroll: true }));
  };

  const returnToContact = () => {
    setError('');
    setStep(1);
  };

  const createOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (!recommendation && !certificate) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/presale/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // recommendation_id 既可能是档案 id，也可能是凭证编号 ——
          // 服务端两者都接受，优先按凭证处理。
          recommendationId: recommendation?.id || certificateId || '',
          certificateId: certificateId || '',
          contact, password, passwordConfirmation,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '订单创建失败');
      setOrder(data.order);
      setShowWechatModal(true);
    } catch (reason: any) {
      setError(reason?.message || '订单创建失败');
    } finally {
      setBusy(false);
    }
  };

  const submitForm = (event: FormEvent) => {
    if (step === 1) {
      event.preventDefault();
      continueToPassword();
      return;
    }
    void createOrder(event);
  };

  const copyOrderNumber = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('订单号复制失败，请长按选择文本');
    }
  };

  if (!recommendationId) return <main className="presale-page presale-page--empty"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回首页</button><div><CircleAlert size={27} /><span className="presale-kicker">CERTIFICATE / 00</span><h1>先调一支<br /><em>属于你的气味。</em></h1><p>生成气味凭证后，才会为你保留一份收藏名额。</p><button type="button" className="atelier-action" onClick={() => navigate('/passive')}>开始调香 <ArrowRight size={17} /></button></div></main>;

  return <main className="presale-page">
    <header className="presale-nav"><button type="button" className="atelier-back" onClick={() => navigate(-1)}><ArrowLeft size={16} /> 返回</button><div><span>PRE-ORDER</span><b>¥5.00</b></div></header>
    <section className="presale-hero"><div><span className="atelier-eyebrow"><i /> 气味凭证 · 人工核款</span><h1>把这份气味，<br /><em>留给你。</em></h1><p>我们会为这支气味签发一份带编号的凭证，并为你保留它的归属。配方内容不随凭证交付。完成前两步后，企业微信联系方式会单独弹出。</p></div><div className="presale-hero__seal"><span>ONE<br />SCENT</span><strong>¥5</strong></div></section>
    {certificate && <section className="presale-context"><span>当前凭证</span><div><strong>{certificate.displayCode}</strong><small>{certificate.materialCount} 种原料构成 · 配方已封存</small></div><span className="presale-locked"><ShieldCheck size={14} /> 配方已密封</span></section>}
    {!certificate && recommendation && <section className="presale-context"><span>当前气味方向</span><div><strong>{recommendation.name}</strong><small>{recommendation.productLabel} · {recommendation.summary}</small></div><span className="presale-locked"><ShieldCheck size={14} /> 配方已密封</span></section>}
    {!order ? <div className="presale-layout">
      <form className={`presale-form presale-form--step-${step}`} onSubmit={submitForm}>
        <div className="presale-stepper" aria-label="预售创建步骤"><span className={step === 1 ? 'is-active' : 'is-complete'}><b>01</b><i />联系方式</span><span className={step === 2 ? 'is-active' : ''}><b>02</b>订单密码</span></div>
        {step === 1 ? <>
          <div className="presale-section-head"><span>01</span><div><small>YOUR CONTACT</small><h2>留下联系方式</h2></div></div>
          <p className="presale-copy">用于企业微信沟通与订单查询。只需填写邮箱或手机号，不用于配送。</p>
          <label className="presale-field"><span><Mail size={15} /> 邮箱或手机号</span><input value={contact} onChange={(event) => setContact(event.target.value)} autoComplete="email" inputMode="email" placeholder="name@example.com 或 13800000000" maxLength={160} required /></label>
          {error && <p className="presale-notice presale-notice--error">{error}</p>}
          <button type="button" className="atelier-action presale-submit" onClick={continueToPassword}>继续设置订单密码 <ArrowRight size={17} /></button>
        </> : <>
          <button type="button" className="presale-step-back" onClick={returnToContact}><ArrowLeft size={15} /> 修改联系方式</button>
          <div className="presale-section-head"><span>02</span><div><small>ORDER PASSWORD</small><h2>设置订单密码</h2></div></div>
          <div className="presale-contact-confirmed"><Mail size={16} /><div><span>联系方式已记录</span><strong>{contact}</strong></div></div>
          <p className="presale-copy">设置 6–20 位字母或数字。请妥善保存，它会和订单号一起用于查询。</p>
          <label className="presale-field"><span><KeyRound size={15} /> 订单密码</span><input ref={passwordInputRef} value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="new-password" minLength={6} maxLength={20} pattern="[A-Za-z0-9]{6,20}" placeholder="请输入 6–20 位字母或数字" required /></label>
          <label className="presale-field"><span><KeyRound size={15} /> 再次确认密码</span><input value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} type="password" autoComplete="new-password" minLength={6} maxLength={20} pattern="[A-Za-z0-9]{6,20}" placeholder="再次输入订单密码" required /></label>
          {error && <p className="presale-notice presale-notice--error">{error}</p>}
          <button type="submit" className="atelier-action presale-submit" disabled={busy || (!recommendation && !certificate)}>{busy ? <>正在创建订单 <Loader2 size={17} className="spin" /></> : <>创建预售订单 <ArrowRight size={17} /></>}</button>
        </>}
        <p className="presale-legal"><ShieldCheck size={15} /> 创建订单即表示你已了解：当前为体验版配方预售，订单创建后 24 小时内等待人工核款。</p>
      </form>
      <aside className="presale-after-note"><span>THE NEXT STEP</span><h2>完成前两步，<br /><em>再联系企业微信。</em></h2><p>先留下联系方式，再设置订单密码。订单创建成功后，企业微信联系方式和订单号会一起出现。</p><div className="presale-after-note__steps"><div><b>01</b><span>留下可用于查询的联系方式</span></div><div><b>02</b><span>设置并确认订单密码</span></div><div><b>03</b><span>弹出企业微信联系方式</span></div></div></aside>
    </div> : <section className="presale-success">
      <div className="presale-success__mark"><Check size={22} /></div><span className="presale-kicker">ORDER CREATED</span><h2>订单已为你保留。</h2><p>企业微信联系方式已单独弹出。请发送下面的订单号并完成 <strong>¥5.00</strong> 人工付款。</p>
      <div className="presale-order-number"><span>订单号</span><strong>{order.orderNumber}</strong><button type="button" onClick={copyOrderNumber} title="复制订单号"><Copy size={16} /> {copied ? '已复制' : '复制'}</button></div>
      <div className="presale-success__meta"><div><span>订单状态</span><strong>{order.statusLabel}</strong></div><div><span>创建时间</span><strong>{formatDate(order.createdAt)}</strong></div><div><span>有效期至</span><strong>{formatDate(order.expiresAt)}</strong></div></div>
      <div className="presale-success__wechat-card"><div><MessageCircle size={19} /><div><span>付款方式</span><strong>企业微信人工付款</strong><small>联系方式已在弹窗中展示</small></div></div><button type="button" onClick={() => setShowWechatModal(true)}><MessageCircle size={15} /> 再次查看联系方式</button></div>
      <p className="presale-notice presale-notice--success"><ShieldCheck size={16} /> 核款完成后，可凭订单号（或联系方式）和订单密码在订单查询页查看你的气味凭证。</p>
      <div className="presale-success__actions"><Link className="atelier-action" to="/orders">进入订单查询 <ArrowRight size={17} /></Link><button type="button" className="presale-text-button" onClick={() => navigate('/')}>返回首页</button></div>
    </section>}
    <footer className="presale-footer"><span>气味凭证 · ¥5.00 / 次</span><Link to="/orders">已有订单？查询凭证状态</Link></footer>
    {showWechatModal && order && <div className="wechat-modal" role="dialog" aria-modal="true" aria-labelledby="wechat-modal-title" onClick={(event) => { if (event.target === event.currentTarget) setShowWechatModal(false); }}>
      <section className="wechat-modal__panel" onClick={(event) => event.stopPropagation()}>
        <header className="wechat-modal__header"><div><span>STEP 03 / CONTACT TO PAY</span><h2 id="wechat-modal-title">企业微信联系方式</h2></div><button type="button" className="wechat-modal__close" onClick={() => setShowWechatModal(false)} aria-label="关闭企业微信联系方式" title="关闭"><X size={18} /></button></header>
        <div className="wechat-modal__layout"><div className="wechat-modal__media"><img src={order.enterpriseWechatPoster || '/brand/enterprise-wechat-poster.jpg'} alt="企业微信二维码海报" /></div><div className="wechat-modal__details"><span className="wechat-modal__eyebrow">YOUR ORDER NUMBER</span><div className="wechat-modal__order-number"><strong>{order.orderNumber}</strong><button type="button" onClick={copyOrderNumber}><Copy size={14} /> {copied ? '已复制' : '复制'}</button></div><p>扫码添加企业微信，发送订单号并完成场外人工付款。核款后，我们会在订单内解锁完整交付稿。</p><ol><li><b>01</b><span>扫码添加企业微信</span></li><li><b>02</b><span>发送订单号：{order.orderNumber}</span></li><li><b>03</b><span>支付 {order.amountText}，等待人工放行</span></li></ol><div className="wechat-modal__amount"><span>应付金额</span><strong>{order.amountText}</strong></div></div></div>
        <footer className="wechat-modal__footer"><button type="button" className="atelier-action" onClick={() => navigate('/orders')}>我已记下，进入订单查询 <ArrowRight size={17} /></button><button type="button" className="presale-text-button" onClick={() => setShowWechatModal(false)}>稍后查看</button></footer>
      </section>
    </div>}
  </main>;
}
