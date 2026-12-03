/**
 * 充值页 —— 选择金额 → 下单 → 扫码加客服。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, Wallet } from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { useAuth } from '../lib/auth';

interface Tier { id: string; amountCents: number; label: string }

export function TopupPage() {
  const navigate = useNavigate();
  const { user, loading, refresh } = useAuth();
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/app/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        setTiers(d.topupTiers ?? []);
        setSelected(d.topupTiers?.[1]?.id ?? d.topupTiers?.[0]?.id ?? '');
      })
      .catch(() => setError('读取充值档位失败'));
  }, []);

  const submit = async () => {
    if (!selected) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/app/topup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tierId: selected }),
      });
      const d = await r.json();
      if (!r.ok || !d.order) throw new Error(d.error || '下单失败');
      await refresh();
      navigate(`/app/order/${d.order.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '下单失败');
      setBusy(false);
    }
  };

  if (loading) return <AppShell title="充值" back><AppLoading /></AppShell>;

  return (
    <AppShell title="充值" back>
      <section className="topup-balance">
        <span><Wallet size={14} /> 当前余额</span>
        <strong>¥{user?.balance ?? '0.00'}</strong>
      </section>

      <section className="app-section">
        <header className="app-section__head"><h2>选择金额</h2></header>
        <div className="topup-grid">
          {tiers.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`topup-tier ${selected === t.id ? 'is-active' : ''}`}
              onClick={() => setSelected(t.id)}
            >
              <strong>{t.label}</strong>
            </button>
          ))}
        </div>
      </section>

      <div className="app-card" style={{ marginBottom: 16 }}>
        <p className="app-hint" style={{ margin: 0 }}>
          付完找客服确认一下，到账就能用。
        </p>
      </div>

      {error && <p className="app-error">{error}</p>}

      <button
        type="button"
        className="app-btn app-btn--primary app-btn--block"
        disabled={busy || !selected}
        onClick={submit}
      >
        {busy ? <Loader2 size={17} className="spin" /> : null}
        {busy ? '正在创建订单' : '去付款'}
        {!busy && <ArrowRight size={17} />}
      </button>
    </AppShell>
  );
}
