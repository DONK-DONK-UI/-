/**
 * 做成香水 —— 把配方做实物寄给客户。
 *
 * 流程：
 *   选规格（5ml / 10ml 滚珠香水油）
 *   → 填收货地址（可从「我的」里的地址带过来）
 *   → 下单拿到订单号 → 扫码付款 → 客服确认 → 制作 → 发货
 *
 * 客户看不到配方成分 —— 那是客服下料用的，这里只展示名字与简介。
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, Check, Droplet, Loader2, Lock, MapPin, Package, Sparkles,
} from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { useAuth } from '../lib/auth';

interface Spec {
  id: string;
  label: string;
  amountCents: number;
  price: string;
  days: string;
  note: string;
}

interface Asset {
  id: string;
  name: string;
  tagline: string;
  cover: string;
}

export function PerfumePage() {
  const navigate = useNavigate();
  const { assetId } = useParams();
  const { user, loading, refresh } = useAuth();

  const [specs, setSpecs] = useState<Spec[] | null>(null);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [spec, setSpec] = useState('');
  const [receiver, setReceiver] = useState('');
  const [phone, setPhone] = useState('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [existing, setExisting] = useState<{ id: string; orderNumber: string } | null>(null);

  // 地址默认带出「我的」里存的
  useEffect(() => {
    if (!user) return;
    if (user.address) {
      setReceiver(user.address.receiver ?? '');
      setPhone(user.address.phone ?? '');
      setDetail(user.address.detail ?? '');
    }
  }, [user]);

  useEffect(() => {
    fetch('/api/app/perfume-specs', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        setSpecs(d.specs ?? []);
        setSpec((d.specs ?? [])[0]?.id ?? '');
      })
      .catch(() => setSpecs([]));
  }, []);

  useEffect(() => {
    if (!assetId || loading) return;
    fetch(`/api/app/assets/${encodeURIComponent(assetId)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (r.status === 401) { navigate('/app/login'); return; }
        if (!r.ok) throw new Error(d.error || '找不到这一支配方');
        setAsset(d.asset as Asset);
      })
      .catch((e) => setError(e instanceof Error ? e.message : '读取失败'));
  }, [assetId, loading, navigate]);

  /**
   * 进页面就查一下这一支是不是已经在做了。
   *
   * 之前只在点提交时才拦（返回 409），用户得把地址填完才知道 ——
   * 白填一遍很烦。现在进页面就查，直接给「去看那一单」。
   */
  useEffect(() => {
    if (!assetId || loading) return;
    fetch('/api/me/orders', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const live = (d.orders ?? []).find(
          (o: {
            kind: string; sourceAssetId?: string; status: string;
            shippingStage?: string; id: string; orderNumber: string;
          }) => o.kind === 'PERFUME' && o.sourceAssetId === assetId
            && (o.status === 'PENDING'
              || (o.status === 'CONFIRMED' && o.shippingStage !== 'DONE')),
        );
        if (live) setExisting({ id: live.id, orderNumber: live.orderNumber });
      })
      .catch(() => { /* 查不到就不拦，提交时还有 409 兜底 */ });
  }, [assetId, loading]);

  if (loading) return <AppShell title="做成香水" back><AppLoading /></AppShell>;

  const chosen = specs?.find((s) => s.id === spec);

  const submit = async () => {
    if (!asset || !spec) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/app/perfume', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: asset.id, specId: spec,
          shipping: { receiver: receiver.trim(), phone: phone.trim(), detail: detail.trim() },
        }),
      });
      const d = await r.json();
      if (r.status === 409 && d.order) {
        // 已经在做了 —— 直接带他去看那一单
        setExisting({ id: d.order.id, orderNumber: d.order.orderNumber });
        setBusy(false);
        return;
      }
      if (!r.ok) throw new Error(d.error || '下单失败');
      await refresh();
      navigate(`/app/order/${d.order.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '下单失败');
      setBusy(false);
    }
  };

  const canSubmit = Boolean(asset && spec && receiver.trim()
    && /^1\d{10}$/.test(phone.trim()) && detail.trim().length >= 6);

  return (
    <AppShell title="做成香水" back>
      {/* 配方 */}
      {asset && (
        <section className="pf-asset">
          <span className="pf-asset__cover">
            {asset.cover ? <img src={asset.cover} alt="" /> : <Sparkles size={18} />}
          </span>
          <div className="pf-asset__body">
            <strong>{asset.name}</strong>
            <small>{asset.tagline}</small>
          </div>
        </section>
      )}

      {existing && (
        <div className="pf-existing">
          <p>这一支已经在做了：<strong className="font-mono">{existing.orderNumber}</strong></p>
          <button
            type="button"
            className="app-btn app-btn--primary app-btn--block"
            onClick={() => navigate(`/app/order/${existing.id}`)}
          >
            看这一单 <ArrowRight size={16} />
          </button>
        </div>
      )}

      {/* 规格 */}
      <section className="app-section">
        <header className="app-section__head"><h2>选规格</h2></header>
        {specs === null ? (
          <AppLoading label="读取规格" />
        ) : (
          <div className="pf-specs">
            {specs.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`pf-spec ${spec === s.id ? 'is-on' : ''}`}
                onClick={() => setSpec(s.id)}
              >
                <span className="pf-spec__top">
                  <Droplet size={15} />
                  <strong>{s.label}</strong>
                  {spec === s.id && <Check size={15} className="pf-spec__tick" />}
                </span>
                <span className="pf-spec__price">¥{s.price}</span>
                <span className="pf-spec__meta">{s.days}发出 · {s.note}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 收货信息 */}
      <section className="app-section">
        <header className="app-section__head">
          <h2>寄到哪</h2>
          <span className="app-badge app-badge--muted"><MapPin size={11} /> 收货地址</span>
        </header>
        <div className="app-card">
          <label className="app-field">
            <span>收货人</span>
            <input
              value={receiver} onChange={(e) => setReceiver(e.target.value)}
              placeholder="姓名" maxLength={40}
            />
          </label>
          <label className="app-field" style={{ marginTop: 12 }}>
            <span>手机号</span>
            <input
              value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder="11 位手机号" inputMode="tel" maxLength={11}
            />
          </label>
          <label className="app-field" style={{ marginTop: 12 }}>
            <span>详细地址</span>
            <textarea
              value={detail} onChange={(e) => setDetail(e.target.value)}
              placeholder="省 / 市 / 区 / 街道门牌"
              maxLength={300} style={{ minHeight: 88 }}
            />
          </label>
        </div>
      </section>

      {/* 说明 */}
      <section className="pf-note">
        <Lock size={14} />
        <div>
          <p>配方成分保密，我们按你的编号下料。</p>
          <p>香水油不含酒精，做好静置 {chosen?.days ?? '3–5 天'} 后发出。</p>
        </div>
      </section>

      {error && <p className="app-error">{error}</p>}

      <button
        type="button"
        className="app-btn app-btn--primary app-btn--block"
        style={{ marginTop: 18 }}
        disabled={!canSubmit || busy}
        onClick={submit}
      >
        {busy ? <Loader2 size={17} className="spin" /> : <Package size={17} />}
        {busy ? '正在下单' : chosen ? `下单 · ¥${chosen.price}` : '下单'}
      </button>

      {!canSubmit && !busy && (
        <p className="app-hint" style={{ textAlign: 'center' }}>
          填好收货信息就能下单
        </p>
      )}
    </AppShell>
  );
}
