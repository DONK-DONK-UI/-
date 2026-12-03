/**
 * 问卷回答 —— 管理端查看。
 *
 * 客服/研究看这个页面：
 *   顶部是回收数与关键分布，下面是每份回答。
 *
 * 分布统计是本地算的，不依赖后端 —— 改问卷不用动后端。
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Loader2, RefreshCw, Users } from 'lucide-react';
import { Link } from 'react-router-dom';

interface Response {
  id: string;
  submittedAt: string;
  ipMasked: string;
  answers: Record<string, unknown>;
}

interface Data {
  total: number;
  responses: Response[];
}

/** 选项题的字段 → 便于阅读的标题。 */
const LABELS: Record<string, string> = {
  q1: 'Q1 想拿来做成香的东西',
  q2: 'Q2 还想试哪些',
  q3: 'Q3 意义',
  q4: 'Q4 在意的事',
  q5: 'Q5 好闻 vs 准确',
  q6: 'Q6 是否理解',
  q7: 'Q7 想怎么用',
  q8: 'Q8 可能放弃的原因',
  q9: 'Q9 过去一年气味消费',
  q10: 'Q10 现在最接近哪种情况',
  q11: 'Q11 想要的参与方式',
  q12: 'Q12 付费意愿',
  q13: 'Q13 是否愿意参与首批',
  q14: 'Q14 什么会让你真的想试',
  contact: '联系方式',
  submitted_at: '提交时间',
};

function fmt(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderValue(v: unknown): string {
  if (v == null || v === '') return '—';
  if (Array.isArray(v)) return v.length ? v.join('、') : '—';
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, string>)
      .map(([k, val]) => `${k}：${val}`).join('\n');
  }
  return String(v);
}

export function SurveyAdminPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [pw, setPw] = useState('');

  const load = async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/admin/survey', { cache: 'no-store' });
      if (r.status === 401) { setNeedPw(true); setLoading(false); return; }
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '读取失败');
      setData(d as Data);
      setNeedPw(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '读取失败');
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const login = async () => {
    setErr('');
    const r = await fetch('/api/admin/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    }).catch(() => null);
    if (!r || !r.ok) { setErr('密码不对'); return; }
    setPw('');
    await load();
  };

  /** 单选题的选项分布 —— 研究最关心的东西。 */
  const distribution = (() => {
    if (!data) return [];
    const single = ['q5', 'q6', 'q9', 'q10', 'q11', 'q12', 'q13'];
    const out: Array<{ key: string; counts: Array<[string, number]> }> = [];
    for (const k of single) {
      const c = new Map<string, number>();
      for (const r of data.responses) {
        const v = r.answers[k];
        if (typeof v === 'string' && v) c.set(v, (c.get(v) ?? 0) + 1);
      }
      if (c.size) {
        out.push({
          key: k,
          counts: Array.from(c.entries()).sort((a, b) => b[1] - a[1]),
        });
      }
    }
    return out;
  })();

  if (needPw) {
    return (
      <div className="adm-login">
        <div className="adm-login__box">
          <h1>问卷回答</h1>
          <p>先登录后台</p>
          <input type="password" value={pw} placeholder="后台密码"
            onChange={(e) => setPw(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void login(); }} />
          <button type="button" className="adm-btn adm-btn--primary" onClick={() => void login()}>
            登录
          </button>
          {err && <p className="adm-login__err">{err}</p>}
          <Link to="/admin" className="adm-login__link">← 回订单后台</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="sq">
      <header className="sq__bar">
        <Link to="/admin" className="sq__back" aria-label="返回"><ArrowLeft size={18} /></Link>
        <h1>问卷回答</h1>
        <button type="button" className="sq__icon" onClick={() => void load()}
          disabled={loading} aria-label="刷新">
          {loading ? <Loader2 size={17} className="spin" /> : <RefreshCw size={17} />}
        </button>
      </header>

      {err && <p className="app-error">{err}</p>}

      {data && (
        <>
          <section className="sq__stats">
            <div className="sq__stat">
              <Users size={15} />
              <strong>{data.total}</strong>
              <span>份回答</span>
            </div>
            <a className="sq__export" href="/api/admin/survey.csv">
              <Download size={15} /> 导出 CSV
            </a>
          </section>

          {distribution.length > 0 && (
            <section className="sq__dists">
              <h2>选项分布</h2>
              {distribution.map((d) => (
                <div key={d.key} className="sq__dist">
                  <p className="sq__dist-title">{LABELS[d.key] ?? d.key}</p>
                  {d.counts.map(([label, n]) => {
                    const pct = Math.round((n / data.total) * 100);
                    return (
                      <div key={label} className="sq__dist-row">
                        <span className="sq__dist-label">{label}</span>
                        <span className="sq__dist-bar">
                          <i style={{ width: `${pct}%` }} />
                        </span>
                        <span className="sq__dist-n">{n}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </section>
          )}

          <section className="sq__list">
            <h2>全部回答</h2>
            {data.responses.length === 0 && <p className="sq__empty">还没有人回答。</p>}
            {data.responses.map((r, i) => (
              <article key={r.id} className="sq__item">
                <button type="button" className="sq__item-head"
                  onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                  <span className="sq__item-no">#{data.total - i}</span>
                  <span className="sq__item-time">{fmt(r.submittedAt)}</span>
                  <span className="sq__item-ip">{r.ipMasked}</span>
                </button>
                {expanded === r.id && (
                  <dl className="sq__item-body">
                    {Object.keys(r.answers)
                      .filter((k) => k !== 'submitted_at')
                      .map((k) => (
                        <div key={k} className="sq__kv">
                          <dt>{LABELS[k] ?? k}</dt>
                          <dd>{renderValue(r.answers[k])}</dd>
                        </div>
                      ))}
                  </dl>
                )}
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
