/**
 * 上架页 —— 从 FAB 进来。
 *
 * 规则（按产品要求）：
 *   图片 —— 可用预设封面，也可自己上传
 *   名字 —— 由原配方决定，不可改
 *   简介 —— 由原配方决定，不可改
 *   备注 —— 可选
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImageIcon, Loader2, Lock, Store } from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { useAuth } from '../lib/auth';

interface Asset {
  id: string;
  name: string;
  tagline: string;
  cover: string;
  listingId: string | null;
}

export function ListAssetPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [covers, setCovers] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [cover, setCover] = useState<string>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !user) navigate('/app/login', { replace: true });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    fetch('/api/me/assets', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const list = (d.assets ?? []) as Asset[];
        setAssets(list);
        const first = list.find((a) => !a.listingId);
        if (first) { setSelected(first.id); setCover(first.cover); }
      })
      .catch(() => setAssets([]));
    fetch('/api/app/config', { cache: 'no-store' })
      .then((r) => r.json()).then((d) => setCovers(d.presetCovers ?? []))
      .catch(() => setCovers([]));
  }, [user]);

  const current = assets?.find((a) => a.id === selected);

  const upload = (file: File) => {
    if (file.size > 600 * 1024) { setError('图片请控制在 600KB 以内'); return; }
    const reader = new FileReader();
    reader.onload = () => setCover(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    if (!current) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/market/listings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId: current.id, note: note.trim(), cover }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '上架失败');
      navigate('/app/market');
    } catch (e) {
      setError(e instanceof Error ? e.message : '上架失败');
      setBusy(false);
    }
  };

  if (loading || assets === null) return <AppShell title="挂到市集" back><AppLoading /></AppShell>;

  const available = assets.filter((a) => !a.listingId);

  return (
    <AppShell title="挂到市集" back>
      {available.length === 0 ? (
        <div className="app-empty">
          <Store size={24} />
          <h2>没有能挂的</h2>
          <p>你还没调过，或者都已经挂出去了。</p>
          <button type="button" className="app-btn app-btn--primary" onClick={() => navigate('/app/make')}>
            去调一支
          </button>
        </div>
      ) : (
        <>
          {/* 选择配方 */}
          <section className="app-section">
            <header className="app-section__head"><h2>挑一支</h2></header>
            <div className="list-picker">
              {available.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`list-picker__item ${selected === a.id ? 'is-active' : ''}`}
                  onClick={() => { setSelected(a.id); setCover(a.cover); }}
                >
                  <img src={a.cover} alt="" />
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 封面 */}
          <section className="app-section">
            <header className="app-section__head"><h2>封面</h2></header>
            <div className="cover-picker__grid">
              {covers.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cover === c ? 'is-active' : ''}
                  onClick={() => setCover(c)}
                >
                  <img src={c} alt="" />
                </button>
              ))}
            </div>
            <label className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 10 }}>
              <input
                type="file" accept="image/*" style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }}
              />
              <ImageIcon size={16} /> 自己上传
            </label>
          </section>

          {/* 锁定字段 */}
          <section className="app-section">
            <header className="app-section__head">
              <h2>名字和介绍</h2>
              <span className="app-badge app-badge--muted"><Lock size={11} /> 不可修改</span>
            </header>
            <div className="app-card">
              <div className="locked-field">
                <span>名称</span>
                <strong>{current?.name}</strong>
              </div>
              <div className="locked-field">
                <span>简介</span>
                <p>{current?.tagline}</p>
              </div>
            </div>
            <p className="app-hint">名字和介绍是调这支时就定下的，改不了。</p>
          </section>

          {/* 备注 */}
          <section className="app-section">
            <header className="app-section__head"><h2>想说点什么 <small style={{ color: 'rgba(241,238,228,.3)' }}>可不写</small></h2></header>
            <label className="app-field">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="适合送人 / 只在冬天用"
                maxLength={200}
                style={{ minHeight: 88 }}
              />
            </label>
            <p className="app-hint">{note.length} / 200</p>
          </section>

          {error && <p className="app-error">{error}</p>}

          <button
            type="button"
            className="app-btn app-btn--primary app-btn--block"
            disabled={busy || !current}
            onClick={submit}
          >
            {busy ? <Loader2 size={17} className="spin" /> : <Store size={16} />}
            {busy ? '正在挂上去' : '挂上去'}
          </button>
        </>
      )}
    </AppShell>
  );
}
