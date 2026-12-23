/**
 * 订单状态页 —— 扫码加客服、等待确认、查看发货进度。
 *
 * 手机端关键：二维码要大、要能长按保存；状态用轮询自动刷新，
 * 用户不用手动刷新页面。
 *
 * 三种订单的落地不一样：
 *   TOPUP   充值 —— 付完钱进余额
 *   FORMULA 香配方 —— 付完钱出现在「我的作品」
 *   PERFUME 实物 —— 付完钱还要制作、发货，这里显示进度与快递单号
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2, Clock, Copy, Loader2, MessageCircle, Package, QrCode,
  Sparkles, Store, Truck, XCircle,
} from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { useAuth } from '../lib/auth';

async function orderRequest(url:string, init:RequestInit = {}) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url,{...init,signal:controller.signal});
    const body = await response.json();
    return {ok:response.ok,json:async()=>body};
  } catch { throw Error('网络超时或响应异常，请核对订单后重试'); }
  finally { window.clearTimeout(timer); }
}

interface OrderView {
  canRedeem?: boolean;
  id: string;
  orderNumber: string;
  kind: 'TOPUP' | 'FORMULA' | 'PERFUME';
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  paymentResolution?: string | null;
  statusLabel: string;
  amount: string;
  createdAt: string;
  sourceText: string | null;
  assetId: string | null;
  asset: { id: string; name: string | null } | null;
  ready: boolean;
  // 实物
  specLabel: string | null;
  shippingStage: 'AWAITING' | 'MAKING' | 'SHIPPED' | 'DONE' | null;
  shippingLabel: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  shippingNote: string | null;
  shipping: { receiver: string; phone: string; detail: string } | null;
}

const POLL_MS = 4000;
/** 等支付结果时用更快的节奏 —— 客户就盯着这一屏，慢一秒都难受。 */
const FAST_POLL_MS = 1500;
/** 从点支付起算，超过这个时间还没确认，就给一句安抚。 */
const WAIT_HINT_MS = 60000;
/** 记「刚才是我发起的支付」，用于从支付宝跳回后识别。 */
const WAIT_KEY = 'sunshine_pay_wait_order';
/** 支付表单容器的 id，用于清理历史遗留的遮罩。 */
const PAY_OVERLAY_ID = 'sunshine-pay-form';

/**
 * 清掉支付表单容器，以及**老版本留下的全屏白遮罩**。
 *
 * 老版本把表单容器做成 position:fixed; inset:0; background:#fff 挂在 body 上。
 * 那个容器不归 React 管，路由切换时不会被清理 ——
 * 客户付完款回来就只看到一片白（配方页其实已经渲染了，被盖住而已）。
 *
 * 这里做两件事：
 *   1. 按 id 删掉自己的容器
 *   2. 兜底扫描 body 的直接子节点，删掉任何全屏不透明的非 React 元素
 *      —— 保证已经在用的浏览器（缓存了老代码）也不会再白屏
 */
function removePayOverlay(): void {
  const own = document.getElementById(PAY_OVERLAY_ID);
  if (own) own.remove();

  // 历史遮罩仅按已知支付用途特征移除；不要删掉其他业务浮层。
  for (const el of Array.from(document.body.children)) {
    if (el.id === 'root') continue;
    if (/^(alipay|sunshine-pay|payment-overlay)[\w-]*$/i.test(el.id)) el.remove();
  }
}

/**
 * 支付等待状态。
 *   idle     没在等（还没点支付，或已确认）
 *   waiting  已跳去支付宝/已跳回，正在等服务端确认
 *   slow     等太久了，给个提示但仍继续等
 */
type PayWait = 'idle' | 'waiting' | 'slow';

/** 支付通道状态。 */
interface PayStatus {
  available: boolean;
  reason?: string;
  enabled?: boolean;
  configured?: boolean;
  callbackReady?: boolean;
  gateway?: string;
}

/** 实物单的进度：待制作 → 制作中 → 已发货 → 已完成 */
const SHIP_STEPS: Array<{ id: string; label: string }> = [
  { id: 'AWAITING', label: '待制作' },
  { id: 'MAKING', label: '制作中' },
  { id: 'SHIPPED', label: '已发货' },
  { id: 'DONE', label: '已完成' },
];

export function OrderPage() {
  const navigate = useNavigate();
  const { orderId } = useParams();
  const { refresh } = useAuth();
  const [order, setOrder] = useState<OrderView | null>(null);
  const [qr, setQr] = useState('/brand/enterprise-wechat-poster.jpg');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  /** 支付通道是否可用（不可用时退回客服二维码收款）。 */
  const [payStatus, setPayStatus] = useState<PayStatus | null>(null);
  const [voucher,setVoucher] = useState('');
  const [redeeming,setRedeeming] = useState(false);
  const redeemOrderId = useRef<string | null>(null);
  const [voucherError,setVoucherError] = useState('');
  const [paying, setPaying] = useState(false);
  /** 是否正在等支付结果（决定轮询节奏和页面提示）。 */
  const [waitingForPay, setWaitingForPay] = useState(false);
  const [payWait, setPayWait] = useState<PayWait>('idle');
  /** 手动「重新查询支付结果」的触发计数 —— 变化时重新向服务端要一次权威结果。 */
  const [pollTick, setPollTick] = useState(0);
  const timer = useRef<number | null>(null);
  /** 只跳一次，避免轮询多次触发跳转。 */
  const jumped = useRef(false);
  /**
   * 「本次进页面期间，亲眼看到订单从未付款变成已付款」。
   *
   * 这是判断「客户刚付完」的可靠信号 —— 比读 URL 参数可靠得多，
   * 因为支付宝的 POST 回跳会丢查询参数。
   * 从「我的订单」点进已付款订单时这个标记不成立，所以不会被动跳走。
   */
  const paidThisVisit = useRef(false);
  /** 记录上一轮看到的状态，用来发现「刚从待付款变成已付款」。 */
  const lastStatus = useRef<string | null>(null);

  /**
   * 轮询订单状态。
   *
   * 为什么必须一直轮询，而不是「跳回来时读一次」
   * -------------------------------------------
   * 支付宝有两条**互不相关**的回调路径：
   *   同步跳转(return_url)  用户付完立刻跳回，很快
   *   异步通知(notify_url)  服务器到服务器，可能晚几秒
   * 两者不同时到达。所以「跳回来时订单已是已付款」这个假设**不成立** ——
   * 之前就是按这个假设写的，结果客户付完回来看到的是「待付款」，
   * 停在那里不动，也不跳转。
   *
   * 正确做法：回来后持续轮询，直到查到已付款为止。
   *
   * 关于安全
   * --------
   * 轮询只读**自己的**订单（服务端校验 order.userId === 当前用户，
   * 不匹配直接 404），返回的 orderView 里没有配方内容 ——
   * 原料与配比始终在 certificate-store 的 sealed 段，任何客户端接口都拿不到。
   */
  useEffect(() => {
    if (!orderId) return;
    let alive = true;

    const poll = async () => {
      try {
        const r = await orderRequest(
          `/api/app/orders/${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || '订单读取失败');
        if (!alive) return;

        const o = d.order as OrderView;
        setOrder(o);
        if (d.serviceQr) setQr(d.serviceQr);
        setLoadError('');

        // 发现「从未付款 → 已付款」：这就是客户刚付完的那一刻
        if (lastStatus.current === 'PENDING' && o.status === 'CONFIRMED') {
          paidThisVisit.current = true;
        }
        lastStatus.current = o.status;

        if (o.status !== 'PENDING' || o.paymentResolution) {
          try { if (sessionStorage.getItem(WAIT_KEY) === orderId) sessionStorage.removeItem(WAIT_KEY); } catch {}
          setWaitingForPay(false);
          setPaying(false);
          setError('');
        }
        if (o.status === 'CONFIRMED') {
          await refresh();
          // 实物单要继续等发货，其余到此为止
          if (o.kind === 'PERFUME' && o.shippingStage !== 'DONE') {
            timer.current = window.setTimeout(poll, POLL_MS);
            return;
          }
          if (timer.current) window.clearTimeout(timer.current);
          return;
        }

        if (o.status === 'CANCELLED' || o.status === 'EXPIRED' || o.paymentResolution) {
          if (timer.current) window.clearTimeout(timer.current);
          return;
        }

        // 还在等支付：用更快的节奏，让「付款成功」尽快被察觉
        timer.current = window.setTimeout(poll, waitingForPay ? FAST_POLL_MS : POLL_MS);
      } catch (e) {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : '读取失败');
        timer.current = window.setTimeout(poll, POLL_MS * 2);
      }
    };

    void poll();
    return () => {
      alive = false;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [orderId, refresh, waitingForPay]);

  const copyOrderNumber = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* 忽略 */ }
  };

  /**
   * 唤起支付宝。
   *
   * 关键点：接口返回的是**一整个 HTML 表单**，不是 URL。
   * 直接 location.href = paymentHtml 只会看到一堆参数、跳不过去 ——
   * 这是接入手机网站支付最常见的错误。
   * 正确做法是把它渲染出来再 submit。
   */
  const isWeChat = typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent);

  const cancelWaitingAndRetry = () => {
    if (!window.confirm('请先核对支付宝账单。确认未扣款后才能退出等待，订单仍然保留。')) return;
    try { sessionStorage.removeItem(WAIT_KEY); } catch { /* 忽略 */ }
    setWaitingForPay(false);
    setPayWait('idle');
    setPaying(false);
    setError('');
  };

  /**
   * 点「支付宝支付」→ 后端生成带完整签名的 GET 跳转链接 → 跳转支付宝。
   * 微信内置浏览器会拦截支付宝，阻止误触发避免卡死在等待状态。
   */
  const payWithAlipay = async () => {
    if (!order || paying) return;
    if (isWeChat) {
      setError('微信内无法直接打开支付宝，请点右上角「···」选择「在默认浏览器打开」完成付款（或使用下方客服二维码）');
      return;
    }
    setPaying(true); setError('');
    try {
      const r = await orderRequest(`/api/app/orders/${order.id}/pay`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '发起支付失败');

      removePayOverlay();

      const rawUrl = String(d.paymentUrl || d.url || '').trim();
      if (rawUrl) {
        const target = new URL(rawUrl, location.origin);
        const allowedHost = target.hostname === 'alipay.com'
          || target.hostname.endsWith('.alipay.com')
          || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1')
            && (target.hostname === 'alipaydev.com' || target.hostname.endsWith('.alipaydev.com')));
        if (target.protocol !== 'https:' || !allowedHost || target.username || target.password) {
          throw new Error('支付目标校验失败，请勿继续付款');
        }
        try { sessionStorage.setItem(WAIT_KEY, order.id); } catch { /* storage unavailable */ }
        setWaitingForPay(true);
        setPayWait('waiting');
        window.location.assign(rawUrl);
        return;
      }

      if (!d.paymentHtml) throw new Error('支付链接为空');

      // 服务端返回的是支付宝生成的 HTML，但不能直接 innerHTML 注入网页。
      // 只提取允许的 HTTPS 支付网关、POST 表单和 hidden 参数，重新构建干净表单。
      const parsed = new DOMParser().parseFromString(String(d.paymentHtml), 'text/html');
      const sourceForm = parsed.querySelector('form');
      if (!sourceForm) throw new Error('支付表单解析失败');
      const action = new URL(sourceForm.getAttribute('action') || '', location.origin);
      const allowedHost = action.hostname === 'alipay.com'
        || action.hostname.endsWith('.alipay.com')
        || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1')
          && (action.hostname === 'alipaydev.com' || action.hostname.endsWith('.alipaydev.com')));
      if (action.protocol !== 'https:' || !allowedHost || action.username || action.password)
        throw new Error('支付目标校验失败，请勿继续付款');
      if ((sourceForm.getAttribute('method') || 'GET').toUpperCase() !== 'POST')
        throw new Error('支付表单提交方式无效');
      const sourceFields = Array.from(sourceForm.querySelectorAll('input'));
      if (sourceFields.length === 0 || sourceFields.length > 80)
        throw new Error('支付参数异常');
      const container = document.createElement('div');
      container.id = PAY_OVERLAY_ID;
      container.hidden = true;
      const form = document.createElement('form');
      form.action = action.toString();
      form.method = 'POST';
      for (const field of sourceFields) {
        const fieldType = (field.getAttribute('type') || 'text').toLowerCase();
        // 第三方返回的确认按钮不复制；仅复制隐含签名参数。
        if (fieldType === 'submit' || fieldType === 'button') continue;
        if (fieldType !== 'hidden') throw new Error('支付表单包含不受支持的字段');
        const name = field.getAttribute('name') || '';
        if (!/^[a-zA-Z0-9_.\-]{1,100}$/.test(name)) throw new Error('支付参数名称无效');
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = field.value;
        form.appendChild(input);
      }
      if (!form.elements.length) throw new Error('支付缺少必要参数');
      container.appendChild(form);
      document.body.appendChild(container);
      try { sessionStorage.setItem(WAIT_KEY, order.id); } catch { /* storage unavailable */ }
      setWaitingForPay(true);
      setPayWait('waiting');
      form.submit();
      /*
        提交后浏览器就跳去支付宝了，这一页不再执行。
        但把等待标记写进 sessionStorage —— 从支付宝跳回来时页面会
        重新加载，需要知道「刚才是我发起的支付，正在等结果」，
        这样回来后立刻进入快节奏轮询 + 显示转圈提示。
      */
    } catch (e) {
      setError(e instanceof Error ? e.message : '发起支付失败');
      setPaying(false);
    }
  };

  /**
   * 刚从支付宝跳回来 → 进入「等支付结果」状态。
   *
   * 为什么用 sessionStorage 而不是 URL 参数：
   * 支付宝 POST 回跳时会**丢掉查询参数**（?returned=1 没了），
   * 之前靠它判断，结果永远不跳。sessionStorage 不受跳转方式影响。
   *
   * 只认「本会话里自己发起的支付」，别人把 URL 发给你也不会误判。
   */
  useEffect(() => {
    if (!orderId) return;
    let pending: string | null = null;
    try { pending = sessionStorage.getItem(WAIT_KEY); } catch { /* 忽略 */ }

    const resume = () => {
      if (document.hidden) return;
      try { if (sessionStorage.getItem(WAIT_KEY) !== orderId) return; } catch { return; }
      setPaying(false);
      setWaitingForPay(true);
      setPollTick(v => v + 1);
    };
    window.addEventListener('pageshow',resume);
    document.addEventListener('visibilitychange',resume);
    if (pending === orderId) {
      setWaitingForPay(true);
      setPayWait('waiting');
    }
    return () => {
      window.removeEventListener('pageshow',resume);
      document.removeEventListener('visibilitychange',resume);
    };
  }, [orderId]);

  /**
   * 等太久就给一句安抚。
   * 不打断轮询 —— 异步通知可能只是慢，最终会到。
   */
  useEffect(() => {
    if (!waitingForPay) return;
    const t = window.setTimeout(() => setPayWait('slow'), WAIT_HINT_MS);
    return () => window.clearTimeout(t);
  }, [waitingForPay]);

  /**
   * 回来后主动找服务端要一次结果。
   *
   * 同步跳转本身不可信（用户不付钱直接改 URL 也能回来），
   * 所以这里不是「读参数就认为付了」，而是让服务端去问支付宝要结果 ——
   * 服务端拿到的是支付宝的权威回答，还会校验金额。
   */
  useEffect(() => {
    if (!orderId || !waitingForPay) return;
    let alive = true;
    orderRequest(`/api/app/orders/${encodeURIComponent(orderId)}/pay-query`, { method: 'POST' })
      .then((r) => { if (!r.ok) throw Error(); return r.json(); })
      .then((d) => {
        if (!alive) return;
        setError('');
        if (d.order) {
          const o = d.order as OrderView;
          setOrder(o);
          if (o.status === 'CONFIRMED') {
            paidThisVisit.current = true;
            lastStatus.current = 'CONFIRMED';
            try { sessionStorage.removeItem(WAIT_KEY); } catch { /* 忽略 */ }
          }
        }
        void refresh();
      })
      .catch(() => { if (alive) setError('暂时无法确认支付结果，请勿重复付款。可核对账单后重新查询。'); });
    return () => { alive = false; };
  }, [orderId, waitingForPay, refresh, pollTick]);

  /** 支付通道状态。 */
  useEffect(() => {
    orderRequest('/api/app/pay/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setPayStatus(d as PayStatus))
      .catch(() => setPayStatus({ available: false, reason: '读取失败' }));
  }, []);

  /**
   * 进页面就清一次遮罩。
   *
   * 这是关键的一道保险：老版本留下的全屏白布就挂在 body 上，
   * React 不管它。从支付宝回来时页面是**原地恢复**（不重新加载），
   * 那块布会一直盖着 —— 配方页渲染好了也看不见。
   * 实测日志确认：回跳时没有任何页面加载请求。
   */
  useEffect(() => {
    removePayOverlay();
  }, []);

  /**
   * 付款成功 → 跳配方页。
   *
   * 放在所有 early return **之前**（hook 顺序必须每次一致，否则 React #310 白屏）。
   *
   * 判断条件刻意「不记状态」：
   *   只要 这一单已付款 + 有配方 → 就跳。
   *
   * 为什么不再判断「是不是刚付过」
   * ----------------------------
   * 试过三种「刚付过」的判据，全都不可靠：
   *   · ?returned=1       支付宝跳回时会覆盖整个 query string，参数必丢
   *   · sessionStorage    支付宝导航回页面时标记会丢（实测：干净打开不跳）
   *   · 轮询发现状态变化   支付宝可能直接让浏览器返回，页面不重新加载
   * 实测确认：只有「看订单自身状态」是可靠的。
   *
   * 副作用是可接受的：从「我的订单」点已付款的单，也会直接进配方 ——
   * 这符合直觉，点一个已付款的订单，想看的就是那支配方。
   * 订单详情仍可从作品页返回，或在待付款/已取消时正常显示。
   */
  useEffect(() => {
    if (!order) return;
    if (jumped.current) return;
    if (order.status !== 'CONFIRMED') return;
    if (!order.assetId) return;
    if (order.kind === 'PERFUME') return;   // 实物单没有配方页，留这看发货进度
    jumped.current = true;
    // 兑换响应和订单轮询都可能先确认交付。仅本次兑换的零元作品触发首次揭晓。
    const freshReveal = redeemOrderId.current === order.id && order.kind === 'FORMULA' && order.amount === '0.00';
    if (freshReveal) {
      try { sessionStorage.setItem(`sunshine_fresh_reveal_${order.assetId}`, '1'); } catch { /* 路由仍会传递标记 */ }
    }
    navigate(`/app/asset/${order.assetId}`, { replace: true, state: freshReveal ? { freshReveal: true } : null });
  }, [order, navigate]);

  if (loadError && !order) {
    return (
      <AppShell title="订单" back>
        <div className="app-empty">
          <XCircle size={26} />
          <h2>订单读不到</h2>
          <p>{loadError}</p>
          <button type="button" className="app-btn app-btn--primary" onClick={() => navigate('/app/me')}>
            回我的
          </button>
        </div>
      </AppShell>
    );
  }

  if (!order) return <AppShell title="订单" back><AppLoading label="读取订单" /></AppShell>;

  const pending = order.status === 'PENDING' && !order.paymentResolution;
  const done = order.status === 'CONFIRMED';
  const cancelled = order.status === 'CANCELLED';
  const isPerfume = order.kind === 'PERFUME';

  const title = pending && order.canRedeem ? '领取作品' : order.kind === 'TOPUP' ? '充值' : isPerfume ? '做成香水' : '付款';

  // 实物单确认后的一句话
  const stageHint = (() => {
    if (!isPerfume || !done) return null;
    switch (order.shippingStage) {
      case 'AWAITING': return '已收到，马上排上制作';
      case 'MAKING': return '正在调，静置几天后发出';
      case 'SHIPPED': return '已经寄出，注意查收';
      case 'DONE': return '这一单完成了';
      default: return '已收到';
    }
  })();

  return (
    <AppShell title={title} back>
      {(error || loadError) && <p className="app-error" role="alert">{error || loadError}</p>}
      {/* 状态条 */}
      <div className={`order-status order-status--${order.status.toLowerCase()}`}>
        {waitingForPay && pending ? (
          <Loader2 size={19} className="spin" />
        ) : done
          ? (isPerfume && order.shippingStage === 'SHIPPED' ? <Truck size={19} /> : <CheckCircle2 size={19} />)
          : cancelled ? <XCircle size={19} /> : <Clock size={19} />}
        <div>
          <strong>
            {waitingForPay && pending ? '正在确认支付结果' : order.statusLabel}
          </strong>
          <small>
            {cancelled ? '订单取消了'
              : waitingForPay && pending
                ? '通常几秒钟，别关掉这一页'
                : pending ? (order.canRedeem ? '调香完成，选择领取方式' : order.ready ? '调好了，去付款' : '正在调…')
                  : (stageHint ?? '好了，去「我的」看看')}
          </small>
        </div>
      </div>

      {/*
        等支付结果时的转圈提示。
        客户付完跳回来，页面要**明确告诉他「在处理」** ——
        否则停在一个「待付款」的页面上，会以为钱白付了。
      */}
      {waitingForPay && pending && (
        <section className="order-waiting-pay">
          <Loader2 size={22} className="spin" />
          <p className="order-waiting-pay__main">正在确认你的支付结果…</p>
          <p className="order-waiting-pay__sub">
            {payWait === 'slow'
              ? '已经等了 60 秒，还没收到支付宝回执。'
              : '付完会自动跳到你的香配方，不用手动操作。'}
          </p>
          {payWait === 'slow' && (
            <>
              <p className="order-waiting-pay__note">
                钱可能已经扣了，请先不要重复支付。可以重新查一次，
                或到「我的 → 我的订单」核对；一直查不到就把订单号发给客服。
              </p>
              <div className="order-waiting-pay__actions">
                <button
                  type="button"
                  className="app-btn app-btn--primary app-btn--block"
                  onClick={() => setPollTick((v) => v + 1)}
                >
                  重新查询支付结果
                </button>
                <button
                  type="button"
                  className="app-btn app-btn--ghost app-btn--block"
                  onClick={cancelWaitingAndRetry}
                >
                  确认未扣款，退出等待
                </button>
                <button
                  type="button"
                  className="app-btn app-btn--ghost app-btn--block"
                  onClick={() => navigate('/app/me')}
                >
                  查看我的订单
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/*
        待付款时的支付区。
        正在等结果（waitingForPay）时**整块不显示** ——
        否则客户看到按钮会再点一次，重复付款。
        等结果的状态由上面的转圈提示承担。
      */}
      {pending && !waitingForPay && (
        <section className="order-pay">
          {order.canRedeem && (
            <div style={{marginBottom:20}}>
              <form style={{background:'#f4f6ef',color:'#183d30',padding:16,borderRadius:16}}
                onSubmit={async e=>{
                  e.preventDefault();
                  if (paying || redeeming || !voucher.trim()) return;
                  redeemOrderId.current = order.id;
                  setRedeeming(true);
                  setVoucherError('');
                  try {
                    const response = await fetch('/api/app/orders/'+order.id+'/redeem',{
                      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:voucher})
                    });
                    const data = await response.json();
                    if (!response.ok || !data.order?.assetId) throw Error(data.error || '请刷新订单核对兑换结果');
                    setOrder(data.order);
                    setVoucher('');
                  } catch(err) {
                    setVoucherError(err instanceof SyntaxError ? '请刷新订单核对兑换结果' : err instanceof Error ? err.message : '请稍后重试');
                  } finally {setRedeeming(false)}
                }}>
                <label htmlFor="creation-code"><strong>使用免费调香码</strong></label>
                <input id="creation-code" value={voucher} onChange={e=>{setVoucher(e.target.value);setVoucherError('')}}
                  disabled={paying || redeeming} placeholder="输入或粘贴一次性调香码" maxLength={64} autoComplete="off" spellCheck={false}
                  style={{width:'100%',boxSizing:'border-box',border:'1px solid #bfcfc4',background:'white',color:'#183d30',fontSize:16,borderRadius:10,padding:12,margin:'12px 0'}} />
                {voucherError && <div role="alert" style={{color:'#993929',marginBottom:10}}>{voucherError}</div>}
                <button className="app-btn app-btn--primary app-btn--block" disabled={paying || redeeming || !voucher.trim()}>
                  {redeeming ? '正在兑换…' : '免费领取作品'}
                </button>
                <small style={{display:'block',marginTop:10}}>每码限用一次。发起支付后，本单不可用码。</small>
              </form>
              <div style={{textAlign:'center',marginTop:18}}>或</div>
            </div>
          )}
          {isWeChat && (
            <div
              role="alert"
              style={{
                marginBottom: 16,
                padding: '14px 16px',
                borderRadius: 12,
                background: '#FFF8E8',
                border: '1px solid #E6C783',
                color: '#5A3E10',
                fontSize: 13.5,
                lineHeight: 1.6,
              }}
            >
              <strong style={{ display: 'block', marginBottom: 4, color: '#3D2907' }}>
                微信内无法直接打开支付宝
              </strong>
              请点右上角「···」选择「在默认浏览器打开」完成付款（或使用下方客服二维码）。
            </div>
          )}
          {payStatus?.available && !isWeChat ? (
            <>
              {!order.canRedeem && <h2>用支付宝付款</h2>}
              <button
                type="button"
                className="app-btn app-btn--primary app-btn--block order-pay__alipay"
                disabled={paying || redeeming}
                onClick={() => void payWithAlipay()}
              >
                {paying ? <Loader2 size={17} className="spin" /> : null}
                {paying ? '正在唤起支付宝' : `支付宝支付 ¥${order.amount}`}
              </button>
              <p className="app-hint" style={{ textAlign: 'center', marginTop: 10 }}>
                付完自动回来，不用手动刷新。
              </p>
            </>
          ) : (
            /*
              支付通道没开时退回人工收款。
              不是「暂不可用」四个字了事 —— 客服二维码还在，
              客人照样能付款，不至于卡死在这里。
            */
            <>
              <h2>扫一下，找客服付款</h2>
              <div className="order-pay__qr">
                <img src={qr} alt="客服企业微信二维码" />
              </div>
              <p className="order-pay__hint">
                <MessageCircle size={13} /> 长按保存，微信扫一扫
              </p>
              <p className="app-hint" style={{ textAlign: 'center' }}>
                把订单号发过去，付完客服会给你确认。
              </p>
            </>
          )}

          <button type="button" className="order-pay__number" onClick={copyOrderNumber}>
            <span>订单号</span>
            <strong className="font-mono">{order.orderNumber}</strong>
            <em>{copied ? '已复制' : <><Copy size={13} /> 复制</>}</em>
          </button>
        </section>
      )}

      {/* 金额 */}
      <section className="order-amount">
        <span>{order.kind === 'TOPUP' ? '充值金额' : isPerfume ? (order.specLabel ?? '香水') : '香配方价格'}</span>
        <strong>¥{order.amount}</strong>
      </section>

      {/* 实物：发货进度 */}
      {isPerfume && done && order.shippingStage && (
        <section className="order-ship">
          <ol className="order-ship__steps">
            {SHIP_STEPS.map((s) => {
              const idx = SHIP_STEPS.findIndex((x) => x.id === order.shippingStage);
              const mine = SHIP_STEPS.findIndex((x) => x.id === s.id);
              const state = mine < idx ? 'done' : mine === idx ? 'now' : 'todo';
              return (
                <li key={s.id} className={`order-ship__step is-${state}`}>
                  <span className="order-ship__dot">
                    {state === 'done' ? <CheckCircle2 size={13} /> : null}
                  </span>
                  <span className="order-ship__label">{s.label}</span>
                </li>
              );
            })}
          </ol>

          {/* 快递单号 —— 发货后客户最关心的信息 */}
          {order.trackingNumber && (
            <div className="order-ship__track">
              <Truck size={15} />
              <div>
                <span>{order.carrier}</span>
                <strong className="font-mono">{order.trackingNumber}</strong>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(order.trackingNumber!);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  } catch { /* 忽略 */ }
                }}
              >
                {copied ? '已复制' : <Copy size={14} />}
              </button>
            </div>
          )}

          {order.shippingNote && (
            <p className="order-ship__note">{order.shippingNote}</p>
          )}
        </section>
      )}

      {/* 收货信息 */}
      {isPerfume && order.shipping && (
        <section className="app-card order-addr">
          <span className="order-addr__label"><Package size={12} /> 寄到</span>
          <p>
            {order.shipping.receiver}　{order.shipping.phone}
          </p>
          <p className="order-addr__detail">{order.shipping.detail}</p>
        </section>
      )}

      {order.sourceText && (
        <section className="app-card">
          <span className="order-source__label">你说的</span>
          <p className="order-source__text">{order.sourceText}</p>
        </section>
      )}

      {/* 已完成：进资产 */}
      {done && order.assetId && !isPerfume && (
        <button
          type="button"
          className="app-btn app-btn--primary app-btn--block"
          onClick={() => navigate(`/app/asset/${order.assetId}`)}
        >
          看看这支 <CheckCircle2 size={17} />
        </button>
      )}
      {done && isPerfume && order.assetId && (
        <button
          type="button"
          className="app-btn app-btn--ghost app-btn--block"
          onClick={() => navigate(`/app/asset/${order.assetId}`)}
        >
          <Sparkles size={16} /> 看这支香配方
        </button>
      )}
      {done && !order.assetId && (
        <button
          type="button"
          className="app-btn app-btn--primary app-btn--block"
          onClick={() => navigate('/app/me')}
        >
          回「我的」
        </button>
      )}

      {/*
        还没点支付的待付款单：给「等客服确认」和「取消」。
        正在等支付结果时不给取消 —— 钱可能已经付了，
        这时候取消会造成「付了钱但订单被撤」的混乱。
      */}
      {pending && !waitingForPay && (
        <>
          <div className="order-waiting">
            <Loader2 size={15} className="spin" />
            <span>你也可以稍后再付，订单会保留</span>
          </div>
          <button
            type="button"
            className="app-btn app-btn--ghost app-btn--block"
            onClick={async () => {
              try {
                const result = await orderRequest(`/api/app/orders/${order.id}/cancel`, { method: 'POST' });
                if (!result.ok) throw Error();
                navigate('/app/me');
              } catch { setError('未能确认取消结果，请刷新订单。'); }
            }}
          >
            取消订单
          </button>
        </>
      )}

      {cancelled && (
        <button type="button" className="app-btn app-btn--primary app-btn--block" onClick={() => navigate('/app/make')}>
          重新做一支
        </button>
      )}
    </AppShell>
  );
}
