import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { surveyAccountPath, surveyLoginPath, useSurveyStatus } from '../lib/use-survey-status';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Check, Loader2,
} from 'lucide-react';

import { Logo } from '../components/Logo';
import {
  MAIN_FLOW, SURVEY_QUESTIONS, branchAfterQ10, questionById,
} from '../lib/survey';

type Answers = Record<string, unknown>;

export function SurveyPage() {
  const navigate = useNavigate();

  /**
   * 问卷页不用 AppShell（它有自己的整屏版式），所以要自己加 sf-light。
   * 不加的话滚动回弹区和状态栏仍是旧的深色底 —— 在浅色页面上很扎眼。
   */
  useEffect(() => {
    document.body.classList.add('sf-light');
    return () => document.body.classList.remove('sf-light');
  }, []);

  /**
   * 是否已进入答题。
   *
   * 开场页单独用这个开关，不能用 step === 0 判断 ——
   * 那样「开始问卷」把 step 设成 1 就会跳过 Q1。
   */
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const [contact, setContact] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const {user, loading} = useAuth();
  const [submittedBy, setSubmittedBy] = useState<string>();
  const status = useSurveyStatus(user?.id);

  /**
   * 流程 = 主线 + 分支。
   *
   * 依赖 answers.q10：一旦 Q10 有答案，分支题自动接在 q10 后面。
   * 因为选项点击本身就触发重渲染，等用户点「下一步」时 flow 已经是最新的，
   * 所以 goNext 只需要 step + 1。
   */
  const flow = useMemo(() => {
    const list = [...MAIN_FLOW];
    const q10 = answers.q10 as string | undefined;
    if (q10) {
      const idx = (questionById('q10')?.options ?? []).indexOf(q10);
      if (branchAfterQ10(idx) === 'q11') list.push('q11', 'q12', 'q13');
      else list.push('q14');
    }
    return list;
  }, [answers.q10]);

  const currentId = flow[step];
  const q = currentId ? questionById(currentId) : undefined;
  /**
   * 进度分母。
   *
   * Q10 答完之前不知道走哪条分支（q11–q13 还是 q14），
   * 所以先按「主线 + 走 q11 的那条」算；答完 Q10 再换成真实总数。
   *
   * 之前直接写 flow.length：Q10 之前是 10，一选完 Q10 立刻变 13，
   * 于是进度条在 Q10 显示「10/10 = 100%」，下一题又变成「11/13 = 85%」——
   * 先满再倒退，看着像坏了。实测复现过。
   */
  const branchKnown = Boolean(answers.q10);
  const total = branchKnown ? flow.length : MAIN_FLOW.length + 3;

  const pickMulti = (id: string, value: string, max?: number, exclusive?: string) => {
    const cur = (answers[id] as string[] | undefined) ?? [];
    let next: string[];
    if (cur.includes(value)) {
      next = cur.filter((x) => x !== value);
    } else if (exclusive && value === exclusive) {
      next = [value];                       // 互斥项：清掉其他
    } else {
      next = exclusive ? cur.filter((x) => x !== exclusive) : [...cur];
      if (max && next.length >= max) {
        setError(`最多选 ${max} 项`);
        window.setTimeout(() => setError(''), 1800);
        return;
      }
      next.push(value);
    }
    setError('');
    setAnswers((a) => ({ ...a, [id]: next }));
  };

  const validate = (): boolean => {
    if (!q) return false;
    const a = answers[q.id];
    if (q.type === 'open') {
      if (!String(a ?? '').trim()) { setError('请先写下一个答案'); return false; }
      return true;
    }
    if (q.type === 'multi') {
      if (!Array.isArray(a) || a.length === 0) { setError('请至少选一项'); return false; }
      return true;
    }
    if (q.type === 'matrix') {
      const m = (a as Record<string, string> | undefined) ?? {};
      if (q.rows!.some((r) => !m[r])) { setError('还有项目没选，请完成全部'); return false; }
      return true;
    }
    if (!a) { setError('请选择一项'); return false; }
    return true;
  };

  const goNext = () => {
    if (!validate()) return;
    setError('');
    setHistory((h) => [...h, step]);
    // flow 已经按最新的 q10 重算过，所以到最后一题就提交，否则往后走一步
    if (step + 1 >= flow.length) { void submit(); return; }
    setStep(step + 1);
  };

  const submit = async () => {
    setBusy(true); setError('');
    const payload: Answers = { ...answers };
    // 补充输入并进答案
    for (const [k, v] of Object.entries(other)) {
      if (v.trim()) payload[`${k}_other`] = v.trim();
    }
    if (contact.trim()) payload.contact = contact.trim();
    payload.submitted_at = new Date().toISOString();
    try {
      const r = await fetch('/api/survey/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: user?.id, answers: payload }),
      });
      const d = await r.json();
      if (r.status === 401) { navigate(surveyLoginPath, { replace: true }); return; }
      if (!(r.status === 409 && d.code === 'SURVEY_COMPLETED') && !(r.ok && d.ok === true))
        throw new Error(d.error || '提交失败，请重试');
      setSubmittedBy(user?.id);
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败，请再试一次');
    } finally { setBusy(false); }
  };

  if (loading || status === 'loading') return <div className="sv"><div className="sv__loading">正在检查填写状态…</div></div>;
  if (status === 'guest') return <Navigate to={surveyLoginPath} replace />;
  if (status === 'completed' || (user && submittedBy === user.id)) return (
    <div className="sv">
      <header className="sv__bar"><span className="sv__brand"><Logo size={19} tone="auto" />用户调查问卷 · 已完成</span></header>
      <div className="sv__done">
        <h1>谢谢你完成这份问卷</h1>
        <p className="sv__done-note">打开抖音扫一扫，关注 SUNSHINE 官方抖音</p>
        <div className="sv__douyin">
          <a href="/brand/douyin-qr.png" target="_blank" rel="noopener noreferrer">
            <img src="/brand/douyin-qr.png" alt="SUNSHINE 官方抖音二维码，点击查看原图" />
          </a>
          <a className="sv__douyin-save" href="/brand/douyin-qr.png" download="SUNSHINE-抖音二维码.png">保存图片</a>
        </div>
        <button type="button" className="app-btn app-btn--primary app-btn--block"
          onClick={() => navigate(surveyAccountPath, {replace:true})}>返回账户与资料</button>
      </div>
    </div>
  );
  if (status === 'error') return (
    <div className="sv"><div className="sv__intro">
      <p>暂时无法确认问卷状态，请稍后重试。</p>
      <button type="button" className="app-btn app-btn--primary" onClick={() => window.location.reload()}>重试</button>
    </div></div>
  );

  // ── 开场 ──
  if (!started) {
    return (
      <div className="sv">
        <header className="sv__bar"><span className="sv__brand"><Logo size={19} tone="auto" />调查问卷</span></header>
        <div className="sv__intro">
          <span className="sv__intro-mark"><Logo size={38} tone="auto" /></span>
          <span className="sv__tag">SUNSHINE</span>
          <h1>如果数据可以变成香</h1>
          <p className="sv__lede">
            一张照片、一段文字、一首音乐、一次旅行、一段关系……
            它们本来没有气味，但都有自己的感觉。我们想理解这些感觉，
            再把它做成一份真的能闻到的香。
          </p>
          <p className="sv__chain">数据 <ArrowRight size={13} /> 感觉 <ArrowRight size={13} /> 香</p>
          <button type="button" className="app-btn app-btn--primary app-btn--block"
            style={{ marginTop: 26 }}
            onClick={() => { setStarted(true); setStep(0); setHistory([]); }}>
            开始问卷
          </button>
          <p className="sv__time">大约 3–4 分钟 · 11–13 题 · 每个账号限填一次</p>
        </div>
      </div>
    );
  }

  if (!q) {
    return (
      <div className="sv">
        <div className="sv__loading">
          <Loader2 size={18} className="spin" /> …
        </div>
      </div>
    );
  }

  const progress = Math.min(100, Math.round(((step + 1) / total) * 100));
  const multiVal = (answers[q.id] as string[] | undefined) ?? [];
  const matrixVal = ((answers[q.id] as Record<string, string>) ?? {});
  const showOther = Boolean(q.otherLabel && multiVal.includes(q.otherLabel!));

  return (
    <div className="sv">
      <header className="sv__bar">
        <button type="button" className="sv__back" aria-label="返回"
          onClick={() => {
            const h = [...history];
            const prev = h.pop();
            // 问卷开头没有可退的上一题时，回首页，而不是停在原地
            if (prev === undefined) { navigate('/app/'); return; }
            setHistory(h);
            setStep(prev);
          }}>
          <ArrowLeft size={18} />
        </button>
        <span className="sv__brand">
          <Logo size={19} tone="auto" />
          {q.no}
        </span>
        <em>{step + 1}/{total}</em>
      </header>

      <div className="sv__progress"><i style={{ width: `${progress}%` }} /></div>

      <div className="sv__q">
        <h2>{q.title}</h2>
        {q.hint && <p className="sv__hint">{q.hint}</p>}

        {/* 开放题 */}
        {q.type === 'open' && (
          <div className="sv__open">
            <textarea
              value={String(answers[q.id] ?? '')}
              maxLength={q.maxLength}
              placeholder="想到什么写什么"
              onChange={(e) => { setError(''); setAnswers((a) => ({ ...a, [q.id]: e.target.value })); }}
            />
            <span className="sv__count">
              {String(answers[q.id] ?? '').length}/{q.maxLength}
            </span>
          </div>
        )}

        {/* 单选 / 多选 */}
        {(q.type === 'single' || q.type === 'multi') && (
          <div className="sv__opts">
            {q.options!.map((o) => {
              const on = q.type === 'multi' ? multiVal.includes(o) : answers[q.id] === o;
              return (
                <button key={o} type="button"
                  className={`sv__opt ${on ? 'is-on' : ''}`}
                  onClick={() => {
                    setError('');
                    if (q.type === 'multi') pickMulti(q.id, o, q.max, q.exclusive);
                    else setAnswers((a) => ({ ...a, [q.id]: o }));
                  }}>
                  <span className={q.type === 'multi' ? 'sv__box' : 'sv__dot'}>
                    {on && <Check size={12} />}
                  </span>
                  <span className="sv__opt-text">{o}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 补充输入 */}
        {showOther && (
          <input
            className="sv__other"
            value={other[q.id] ?? ''}
            maxLength={120}
            placeholder={q.otherPlaceholder ?? '说说是什么'}
            onChange={(e) => setOther((o) => ({ ...o, [q.id]: e.target.value }))}
          />
        )}

        {/* 矩阵题 */}
        {q.type === 'matrix' && (
          <div className="sv__matrix">
            {q.rows!.map((row) => (
              <div key={row} className="sv__mrow">
                <p>{row}</p>
                <div className="sv__mscale">
                  {q.scale!.map((s, si) => {
                    const on = matrixVal[row] === s;
                    return (
                      <button key={s} type="button"
                        className={`sv__mbtn ${on ? 'is-on' : ''}`}
                        onClick={() => {
                          setError('');
                          setAnswers((a) => ({
                            ...a, [q.id]: { ...(a[q.id] as object ?? {}), [row]: s },
                          }));
                        }}>
                        <span className="sv__mnum">{si + 1}</span>
                        <span className="sv__mlabel">{s}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Q13 的联系方式 */}
        {q.id === 'q13' && typeof answers.q13 === 'string'
          && ['愿意，我现在就有东西想做', '愿意，但还没想好做什么'].includes(answers.q13 as string) && (
          <input
            className="sv__other"
            value={contact}
            maxLength={80}
            placeholder="微信 / 手机号（不填也行）"
            onChange={(e) => setContact(e.target.value)}
          />
        )}

        {error && <p className="sv__err">{error}</p>}

        <button type="button" className="app-btn app-btn--primary app-btn--block sv__next"
          disabled={busy} onClick={goNext}>
          {busy ? <Loader2 size={17} className="spin" /> : null}
          {busy ? '提交中' : (step + 1 >= flow.length ? '提交' : '下一步')}
        </button>
      </div>
    </div>
  );
}
