/**
 * 共同创作（共享复配配方，产品定义 V1.0 §5.1）。
 *
 *   /app/shared          我参与的共同创作 + 发起
 *   /app/shared/:id      参与者、各自线索、生成（发起人付款）、确认、关系记录
 *   /app/join/:token     邀请落地页：登录 → 加入 → 留下线索
 *
 * 融合要点：
 *   - 重构版：确认规则（全员 / 发起人）、新线索进入即确认失效、版本记录
 *   - 仓库版：真实调香链路与订单、作品资产，参与者只读查看共同作品
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, Copy, Loader2, Plus, Sparkles, Users } from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { FeelingRadar, GroupBands, PendingBadge, SsSection } from '../components/v2/ScentReport';
import { useAuth } from '../lib/auth';
import { displayCover } from '../lib/cover-style';
import { DIM_CN, GROUPS, highDims, type Dimension } from '../lib/dimensions';
import { api, inviteLink, runMake, type SharedProject, type SharedSummary } from '../lib/shared-api';

const STATUS_CN: Record<SharedProject['status'], string> = {
  collecting: '收集线索中', drafted: '待确认', confirmed: '已共同确认',
};

function fmt(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 未登录时去登录，登录后回到当前页。 */
function useLoginGate() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (!loading && !user) {
      navigate(`/app/login?returnTo=${encodeURIComponent(location.pathname)}`, { replace: true });
    }
  }, [loading, user, navigate, location.pathname]);
  return { user, loading };
}

// ───────────────────────────────────────────────────────────────────────────
// 列表 + 发起
// ───────────────────────────────────────────────────────────────────────────

export function SharedListPage() {
  const navigate = useNavigate();
  const { user, loading } = useLoginGate();
  const [list, setList] = useState<SharedSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', theme: '', emotion: '', experience: '', name: '', confirmRule: 'all' as 'all' | 'owner' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api<{ projects: SharedSummary[] }>('/api/shared').then((d) => setList(d.projects)).catch((e) => setError(e.message));
  }, [user]);

  const create = async () => {
    setBusy(true); setError('');
    try {
      const d = await api<{ project: SharedProject }>('/api/shared', {
        method: 'POST', body: JSON.stringify({ ...form, name: form.name || user?.username }),
      });
      navigate(`/app/shared/${d.project.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : '发起失败'); } finally { setBusy(false); }
  };

  if (loading || !user) return <AppShell title="共同创作" back><AppLoading label="读取" /></AppShell>;

  return (
    <AppShell title="共同创作" back>
      <SsSection no="01" en="TOGETHER" title="一支共同拥有的气味">
        <p>邀请家人、朋友或伴侣，各自留下一段对同一件事的感觉。SUNSHINE 把这些线索合成一支香，所有人确认后，它就是你们共同拥有的气味。</p>
        <p className="ss-lead">它表达的是共同经历唤起的感觉，不是对任何人的心理判断。</p>
        {!creating && (
          <button type="button" className="app-btn app-btn--primary app-btn--block" onClick={() => setCreating(true)}>
            <Plus size={15} /> 发起一次共同创作
          </button>
        )}
        {creating && (
          <div>
            <label className="ss-field"><span>作品名（可后改）</span>
              <input value={form.title} maxLength={40} placeholder="比如：那年夏天" onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="ss-field"><span>共同主题 *</span>
              <input value={form.theme} maxLength={200} placeholder="一起想留下的那件事" onChange={(e) => setForm({ ...form, theme: e.target.value })} />
            </label>
            <label className="ss-field"><span>共同情绪（可选）</span>
              <input value={form.emotion} maxLength={120} placeholder="比如：不舍、轻松" onChange={(e) => setForm({ ...form, emotion: e.target.value })} />
            </label>
            <label className="ss-field"><span>共同经历（可选）</span>
              <textarea value={form.experience} maxLength={300} placeholder="发生了什么、在哪里" onChange={(e) => setForm({ ...form, experience: e.target.value })} />
            </label>
            <label className="ss-field"><span>你在这次创作里的称呼</span>
              <input value={form.name} maxLength={20} placeholder={user.username} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <div className="ss-field"><span>确认方式</span>
              <div className="ss-seg" role="radiogroup" aria-label="确认方式">
                {(['all', 'owner'] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={form.confirmRule === r}
                    className={form.confirmRule === r ? 'is-on' : ''} onClick={() => setForm({ ...form, confirmRule: r })}>
                    {r === 'all' ? '全员确认' : '发起人确认'}
                  </button>
                ))}
              </div>
            </div>
            {error && <p className="app-error">{error}</p>}
            <button type="button" className="app-btn app-btn--primary app-btn--block" style={{ marginTop: 14 }}
              disabled={busy || !form.theme.trim()} onClick={() => void create()}>
              {busy && <span className="app-spinner" />} 创建并邀请
            </button>
          </div>
        )}
      </SsSection>

      <SsSection no="02" en="MY PROJECTS" title="我参与的">
        {list === null ? <AppLoading label="读取" /> : list.length === 0 ? (
          <p className="ss-lead">还没有。发起一次，或者打开朋友发来的邀请链接。</p>
        ) : (
          <div className="ss-people">
            {list.map((p) => (
              <button key={p.id} type="button" className="ss-person" style={{ width: '100%', border: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
                onClick={() => navigate(`/app/shared/${p.id}`)}>
                <span className="ss-person__avatar"><Users size={15} /></span>
                <span className="ss-person__name">
                  {p.assetName ?? p.title}
                  <small>{p.participantsCount} 人参与 · {p.contributorsCount} 人留下线索{p.isOwner ? ' · 我发起' : ''}</small>
                </span>
                <span className={`ss-tag ${p.status === 'confirmed' ? 'ss-tag--ok' : p.status === 'drafted' ? 'ss-tag--wait' : ''}`}>{STATUS_CN[p.status]}</span>
              </button>
            ))}
          </div>
        )}
        {error && !creating && <p className="app-error">{error}</p>}
      </SsSection>
    </AppShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 留下线索
// ───────────────────────────────────────────────────────────────────────────

function ContributionForm({
  initial, onSubmit, busy, submitLabel,
}: {
  initial?: { text: string; dims: Record<string, string> } | null;
  onSubmit: (text: string, dims: Record<string, string>) => void;
  busy: boolean;
  submitLabel: string;
}) {
  const [text, setText] = useState(initial?.text ?? '');
  const [dims, setDims] = useState<Record<string, string>>(initial?.dims ?? {});
  const cycle = (d: Dimension) => setDims((cur) => {
    const next = { ...cur };
    if (!cur[d]) { if (Object.keys(cur).length >= 6) return cur; next[d] = 'HIGH'; }
    else if (cur[d] === 'HIGH') next[d] = 'LOW';
    else delete next[d];
    return next;
  });
  return (
    <div>
      <label className="ss-field"><span>这件事让你想起什么画面、气味或感觉？</span>
        <textarea value={text} maxLength={600} placeholder="比如：傍晚的海风，大家都晒得有点红，汽水还是凉的" onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="ss-field">
        <span>想要的方向（可选，最多 6 个；点一次「更强」，再点「更轻」，再点取消）</span>
        {GROUPS.map((g) => (
          <div key={g.label} className="ss-seg" style={{ marginTop: 6 }} aria-label={g.label}>
            {g.dims.map((d) => (
              <button key={d} type="button" className={dims[d] ? 'is-on' : ''} aria-pressed={Boolean(dims[d])} onClick={() => cycle(d)}>
                {DIM_CN[d]}{dims[d] === 'HIGH' ? ' ↑' : dims[d] === 'LOW' ? ' ↓' : ''}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="ss-lead" style={{ marginTop: 10 }}>你写的内容会被这次共同创作的其他参与者看到。</p>
      <button type="button" className="app-btn app-btn--primary app-btn--block" style={{ marginTop: 10 }}
        disabled={busy || (!text.trim() && !Object.keys(dims).length)} onClick={() => onSubmit(text.trim(), dims)}>
        {busy && <span className="app-spinner" />} {submitLabel}
      </button>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 详情
// ───────────────────────────────────────────────────────────────────────────

export function SharedDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useLoginGate();
  const [p, setP] = useState<SharedProject | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const reload = useCallback(() => {
    api<{ project: SharedProject }>(`/api/shared/${encodeURIComponent(id)}`)
      .then((d) => setP(d.project)).catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => { if (user) reload(); }, [user, reload]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : '操作失败'); } finally { setBusy(''); }
  };

  if (loading || !user || (!p && !error)) return <AppShell title="共同创作" back><AppLoading label="读取" /></AppShell>;
  if (!p) {
    return (
      <AppShell title="共同创作" back>
        <div className="app-empty"><h2>没打开</h2><p>{error}</p>
          <Link to="/app/shared" className="app-btn app-btn--primary">回共同创作</Link></div>
      </AppShell>
    );
  }

  const contribute = (text: string, dims: Record<string, string>) => act('contribute', async () => {
    const d = await api<{ project: SharedProject }>(`/api/shared/${p.id}/contribution`, { method: 'PUT', body: JSON.stringify({ text, dims }) });
    setP(d.project); setEditing(false);
  });

  const generate = () => act('generate', async () => {
    const { payload } = await api<{ payload: Record<string, unknown> }>(`/api/shared/${p.id}/compose`);
    const orderId = await runMake(user.id, payload, () => setBusy('generate'));
    const d = await api<{ project: SharedProject }>(`/api/shared/${p.id}/order`, { method: 'POST', body: JSON.stringify({ orderId }) });
    setP(d.project);
    navigate(`/app/order/${orderId}`);
  });

  const confirm = () => act('confirm', async () => {
    const d = await api<{ project: SharedProject }>(`/api/shared/${p.id}/confirm`, { method: 'POST' });
    setP(d.project);
  });

  const me = p.participants.find((x) => x.isMe);
  const needed = Math.max(0, p.minContributors - p.contributorsCount);
  const waitingAsset = p.order && !p.asset;
  const stale = p.status === 'collecting' && p.version > 0;

  return (
    <AppShell title="共同创作" back>
      <SsSection no="01" en="SHARED FORMULA" title={p.asset?.name ?? p.title}
        aside={<span className={`ss-tag ${p.status === 'confirmed' ? 'ss-tag--ok' : p.status === 'drafted' ? 'ss-tag--wait' : ''}`}>{STATUS_CN[p.status]}</span>}>
        <dl className="ss-kv" style={{ marginTop: 0 }}>
          <dt>共同主题</dt><dd>{p.theme}</dd>
          {p.emotion && <><dt>共同情绪</dt><dd>{p.emotion}</dd></>}
          {p.experience && <><dt>共同经历</dt><dd>{p.experience}</dd></>}
          <dt>确认方式</dt><dd>{p.confirmRule === 'all' ? '留下线索的每个人都确认' : '发起人确认'}</dd>
          {p.version > 0 && <><dt>配方版本</dt><dd>v{p.version}{stale ? '（有新线索，待重新生成）' : ''}</dd></>}
        </dl>
      </SsSection>

      {p.isOwner && p.inviteToken && (
        <div className="ss-card">
          <h3>邀请参与</h3>
          <p>把链接发给 TA。对方登录后就能加入并留下自己的感觉线索。</p>
          <div className="ss-copy">
            <input readOnly value={inviteLink(p.inviteToken)} aria-label="邀请链接" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="app-btn app-btn--ghost" onClick={() => {
              void navigator.clipboard?.writeText(inviteLink(p.inviteToken!)).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); });
            }}>
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? '已复制' : '复制'}
            </button>
          </div>
        </div>
      )}

      <SsSection no="02" en="PARTICIPANTS" title={`参与者 · ${p.participants.length}`}>
        <div className="ss-people">
          {p.participants.map((x) => (
            <div key={x.key}>
              <div className="ss-person">
                <span className="ss-person__avatar">{x.name.slice(0, 1)}</span>
                <span className="ss-person__name">
                  {x.name}{x.isMe ? '（我）' : ''}
                  <small>{[x.isOwner ? '发起人' : null, x.relation, `${fmt(x.joinedAt)} 加入`].filter(Boolean).join(' · ')}</small>
                </span>
                {p.order && x.contributed
                  ? <span className={`ss-tag ${x.confirmed ? 'ss-tag--ok' : 'ss-tag--wait'}`}>{x.confirmed ? '已确认' : '待确认'}</span>
                  : <span className={`ss-tag ${x.contributed ? 'ss-tag--ok' : ''}`}>{x.contributed ? '已留线索' : '还没留'}</span>}
              </div>
              {x.contribution && (
                <p className="ss-lead" style={{ margin: '6px 4px 0 48px' }}>
                  {x.contribution.text || '（只选了方向）'}
                  {Object.keys(x.contribution.dims).length > 0 && (
                    <> · {Object.entries(x.contribution.dims).map(([d, b]) => `${DIM_CN[d as Dimension]}${b === 'HIGH' ? '↑' : '↓'}`).join(' ')}</>
                  )}
                </p>
              )}
            </div>
          ))}
        </div>
      </SsSection>

      <SsSection no="03" en="MY CLUES" title={me?.contributed ? '我的感觉线索' : '留下我的感觉线索'}>
        {me?.contributed && !editing ? (
          <>
            <p>{p.myContribution?.text || '（只选了方向）'}</p>
            <button type="button" className="app-btn app-btn--ghost app-btn--block" onClick={() => setEditing(true)}>修改我的线索</button>
            {p.order && <p className="ss-lead" style={{ marginTop: 8 }}>修改后，已生成的版本需要重新生成并由大家重新确认。</p>}
          </>
        ) : (
          <ContributionForm initial={p.myContribution} busy={busy === 'contribute'} submitLabel="保存我的线索" onSubmit={contribute} />
        )}
      </SsSection>

      <SsSection no="04" en="GENERATE & CONFIRM" title="生成与确认">
        {p.asset && !stale && (
          <div style={{ marginBottom: 12 }}>
            <img src={displayCover(p.asset.cover)} alt="" style={{ width: '100%', borderRadius: 12, aspectRatio: '16/9', objectFit: 'cover' }} />
            <p className="work-desc__poem" style={{ marginTop: 10 }}>{p.asset.tagline}</p>
            {p.asset.feeling24D && (
              <>
                <FeelingRadar feeling={p.asset.feeling24D} />
                <div className="ss-highs">{highDims(p.asset.feeling24D).map((d) => <span key={d}>{DIM_CN[d]}</span>)}</div>
                <details><summary className="ss-meta" style={{ cursor: 'pointer', padding: '8px 0' }}>查看 24 个方向</summary>
                  <GroupBands feeling={p.asset.feeling24D} origins={p.asset.feelingOrigins} compact />
                </details>
              </>
            )}
          </div>
        )}
        {needed > 0 && <p>还差 <strong>{needed}</strong> 位参与者留下线索，才能生成共同配方。</p>}
        {waitingAsset && !stale && <p>共同配方 v{p.version} 已下单，{p.isOwner ? '完成付款并经确认后' : '发起人完成付款并经确认后'}，大家就能看到作品并确认。</p>}
        {p.isOwner && p.canGenerate && (p.version === 0 || stale) && (
          <>
            <p className="ss-lead">生成会走正式调香并创建订单（与单人调香同价），由你付款；作品归入你的作品集，参与者在这里共同查看与确认。</p>
            <button type="button" className="app-btn app-btn--primary app-btn--block" disabled={Boolean(busy)} onClick={() => void generate()}>
              {busy === 'generate' ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
              {busy === 'generate' ? '正在配这一支…' : p.version ? `按新线索重新生成 v${p.version + 1}` : `生成共同配方（${p.contributorsCount} 位参与者）`}
            </button>
          </>
        )}
        {p.order?.id && p.isOwner && waitingAsset && !stale && (
          <button type="button" className="app-btn app-btn--ghost app-btn--block" onClick={() => navigate(`/app/order/${p.order!.id}`)}>
            查看订单 <ArrowRight size={15} />
          </button>
        )}
        {p.asset && !stale && p.status !== 'confirmed' && me && (p.confirmRule === 'owner' ? me.isOwner : me.contributed) && !me.confirmed && (
          <button type="button" className="app-btn app-btn--primary app-btn--block" disabled={Boolean(busy)} onClick={() => void confirm()}>
            {busy === 'confirm' && <span className="app-spinner" />} 这就是我们的气味，确认 v{p.version}
          </button>
        )}
        {p.asset && p.isOwner && (
          <button type="button" className="app-btn app-btn--ghost app-btn--block" style={{ marginTop: 8 }} onClick={() => navigate(`/app/asset/${p.asset!.id}`)}>
            查看完整作品档案 <ArrowRight size={15} />
          </button>
        )}
        {p.status === 'confirmed' && <p className="ss-stat">已于 {fmt(p.confirmedAt ?? '')} 共同确认 · 计入每位参与者的个人气味 IP 轨迹 <PendingBadge /></p>}
        {error && <p className="app-error">{error}</p>}
      </SsSection>

      <SsSection no="05" en="RECORD" title="关系记录">
        <ol className="ss-log">
          {[...p.log].reverse().map((l, i) => <li key={i}><time>{fmt(l.at)}</time><span>{l.text}</span></li>)}
        </ol>
      </SsSection>
    </AppShell>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// 邀请落地
// ───────────────────────────────────────────────────────────────────────────

interface Invite {
  id: string; title: string; theme: string; emotion: string | null; experience: string | null;
  owner: string; confirmRule: 'all' | 'owner'; participantsCount: number; joined: boolean; full: boolean;
}

export function SharedJoinPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useLoginGate();
  const [inv, setInv] = useState<Invite | null>(null);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api<{ invite: Invite }>(`/api/shared/invite/${encodeURIComponent(token)}`)
      .then((d) => { if (d.invite.joined) navigate(`/app/shared/${d.invite.id}`, { replace: true }); else setInv(d.invite); })
      .catch((e) => setError(e.message));
  }, [user, token, navigate]);

  const join = async () => {
    setBusy(true); setError('');
    try {
      const d = await api<{ project: SharedProject }>(`/api/shared/invite/${encodeURIComponent(token)}/join`, {
        method: 'POST', body: JSON.stringify({ name: name || user?.username, relation }),
      });
      navigate(`/app/shared/${d.project.id}`, { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : '加入失败'); } finally { setBusy(false); }
  };

  if (loading || !user || (!inv && !error)) return <AppShell title="共同创作邀请" back={false}><AppLoading label="读取邀请" /></AppShell>;
  if (!inv) {
    return (
      <AppShell title="共同创作邀请">
        <div className="app-empty"><h2>无法打开</h2><p>{error}</p><Link to="/app/shared" className="app-btn app-btn--primary">回共同创作</Link></div>
      </AppShell>
    );
  }
  return (
    <AppShell title="共同创作邀请">
      <SsSection no="01" en="INVITATION" title={`${inv.owner} 邀请你共同创作一份气味`}>
        <dl className="ss-kv" style={{ marginTop: 0 }}>
          <dt>作品</dt><dd>{inv.title}</dd>
          <dt>共同主题</dt><dd>{inv.theme}</dd>
          {inv.emotion && <><dt>共同情绪</dt><dd>{inv.emotion}</dd></>}
          {inv.experience && <><dt>共同经历</dt><dd>{inv.experience}</dd></>}
          <dt>已参与</dt><dd>{inv.participantsCount} 人</dd>
          <dt>确认方式</dt><dd>{inv.confirmRule === 'all' ? '全员确认' : '发起人确认'}</dd>
        </dl>
        <label className="ss-field"><span>你在这次创作里的称呼</span>
          <input value={name} maxLength={20} placeholder={user.username} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="ss-field"><span>和 {inv.owner} 的关系（可选）</span>
          <input value={relation} maxLength={20} placeholder="比如：大学室友" onChange={(e) => setRelation(e.target.value)} />
        </label>
        {error && <p className="app-error">{error}</p>}
        <button type="button" className="app-btn app-btn--primary app-btn--block" style={{ marginTop: 14 }}
          disabled={busy || inv.full} onClick={() => void join()}>
          {busy && <span className="app-spinner" />} {inv.full ? '人数已满' : '加入，然后留下我的感觉线索'}
        </button>
        <p className="ss-lead" style={{ marginTop: 10 }}>加入不收费；共同配方由发起人生成并付款。</p>
      </SsSection>
    </AppShell>
  );
}
