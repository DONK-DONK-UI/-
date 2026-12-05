import { useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, Sparkles, X } from 'lucide-react';
import type { PresetScentPublic } from '../lib/preset-scents';

const DIRECTION_OPTIONS = [
  '小众猎奇记忆',
  '美食甜点香',
  '草本植物/药香',
  '特定花果',
  '城市/天气氛围',
  '其他',
];

const BUDGET_OPTIONS = [
  '10ml 试香（¥9.9 左右）',
  '30ml 日常瓶（¥19.9–¥39）',
  '50ml 定制礼盒（¥68–¥128）',
];

interface ScentWishModalProps {
  initialPrompt: string;
  nearestPreset: PresetScentPublic;
  onClose: () => void;
  onOpenNearest: (preset: PresetScentPublic) => void;
}

export function ScentWishModal({
  initialPrompt,
  nearestPreset,
  onClose,
  onOpenNearest,
}: ScentWishModalProps) {
  const [promptText, setPromptText] = useState(initialPrompt);
  const [directions, setDirections] = useState<string[]>([]);
  const [budgetTier, setBudgetTier] = useState(BUDGET_OPTIONS[1]);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wishCode, setWishCode] = useState('');

  const toggleDirection = (dir: string) => {
    setDirections((prev) =>
      prev.includes(dir) ? prev.filter((x) => x !== dir) : [...prev, dir],
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptText.trim()) {
      setError('请写下你想要的气味灵感');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/app/scent-wishes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptText: promptText.trim(),
          expectedDirections: directions,
          budgetTier,
          contact: contact.trim(),
          nearestPresetId: nearestPreset.preset_id,
          nearestPresetName: nearestPreset.name,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '提交失败，请重试');
      setWishCode(d.wish?.wishCode || 'WISH-OK');
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="新香研发中许愿反馈" onClick={onClose}>
      <div className="sheet market-detail-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__handle" aria-hidden="true" />
        <div
          className="market-detail__cover"
          style={{ background: 'linear-gradient(145deg, #10281F 0%, #1B4233 60%, #132D23 100%)', minHeight: 132 }}
        >
          <button type="button" className="market-detail__close" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
          <div className="market-detail__cover-meta">
            <span>SCENT LAB · 新香研发中</span>
            <h2 style={{ fontSize: 20 }}>你的灵感很特别，我们正在努力配置这款香</h2>
            <small style={{ display: 'block', marginTop: 6, lineHeight: 1.55 }}>
              现有 12 支成品香里，暂时还没有能完全接住你这段感觉的那一支。我们不想随便拿相近的味道敷衍你——把你的想法留下来，调香师会优先为你研发。
            </small>
          </div>
        </div>

        {wishCode ? (
          <div className="market-voucher-card" style={{ marginTop: 14 }}>
            <span className="market-voucher-card__eyebrow">已收录进 SUNSHINE 研发清单</span>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={17} /> 许愿编号：{wishCode}
            </h4>
            <p>调香师已收到你的灵感，新香调好后会第一时间优先通知你试闻。</p>
            <button type="button" className="market-voucher-card__copy" onClick={onClose}>
              返回调香主页
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} style={{ marginTop: 14, display: 'grid', gap: 12 }}>
            <label className="app-field">
              <span>你想要的气味灵感</span>
              <textarea
                value={promptText}
                onChange={(e) => setPromptText(e.target.value.slice(0, 500))}
                rows={3}
                placeholder="描述你想闻到的画面、食材、植物或氛围"
                required
              />
            </label>

            <div>
              <span style={{ display: 'block', fontSize: 12, color: '#4A544E', marginBottom: 6 }}>
                最接近的期待方向（可多选）
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {DIRECTION_OPTIONS.map((dir) => {
                  const on = directions.includes(dir);
                  return (
                    <button
                      key={dir}
                      type="button"
                      className={`market-filter-pill ${on ? 'is-active' : ''}`}
                      onClick={() => toggleDirection(dir)}
                    >
                      {dir}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span style={{ display: 'block', fontSize: 12, color: '#4A544E', marginBottom: 6 }}>
                期待规格与预算
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {BUDGET_OPTIONS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={`market-filter-pill ${budgetTier === b ? 'is-active' : ''}`}
                    onClick={() => setBudgetTier(b)}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <label className="app-field">
              <span>新品上线通知方式 <em className="auth-optional">选填</em></span>
              <input
                value={contact}
                onChange={(e) => setContact(e.target.value.slice(0, 120))}
                placeholder="微信号或邮箱（新香调好后第一时间邀你试闻）"
              />
            </label>

            {error && <p className="app-error">{error}</p>}

            <button type="submit" className="app-btn app-btn--primary app-btn--block" disabled={busy}>
              {busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {busy ? '提交中…' : '提交新香许愿报告'}
            </button>
          </form>
        )}

        <button
          type="button"
          className="market-detail__custom-link"
          style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
          onClick={() => onOpenNearest(nearestPreset)}
        >
          等待新香期间，也可以先看看现有市集里气质最接近的一支：《{nearestPreset.name}》 <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
}
