import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, Sparkles } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';

type StageState = 'complete' | 'active' | 'pending';

interface AnalysisJob {
  id: string;
  status: 'queued' | 'analyzing' | 'complete' | 'failed';
  progress: number;
  etaSeconds: number;
  recommendationId?: string;
  error?: string;
  stages: Array<{ id: string; label: string; detail: string; state: StageState }>;
  generation: { label: string; disclaimer: string };
}

function remaining(seconds: number) {
  if (seconds <= 0) return '即将完成';
  return `约 ${Math.max(1, seconds)} 秒`;
}

export function AnalysisPage() {
  const navigate = useNavigate();
  const { jobId } = useParams();
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [error, setError] = useState('');
  const sentToResult = useRef(false);

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`/api/scent/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '分析任务暂时无法读取');
        if (!active) return;
        setJob(data.job);
        if (data.job.status === 'complete' && data.job.recommendationId && !sentToResult.current) {
          sentToResult.current = true;
          window.setTimeout(() => navigate(`/result/${encodeURIComponent(data.job.recommendationId)}`, { replace: true }), 700);
          return;
        }
        if (data.job.status !== 'failed') timer = window.setTimeout(poll, 900);
      } catch (err: any) {
        if (active) setError(err?.message || '分析任务暂时无法读取');
      }
    };
    void poll();
    return () => { active = false; if (timer) window.clearTimeout(timer); };
  }, [jobId, navigate]);

  const current = job?.stages.find((stage) => stage.state === 'active') || job?.stages.at(-1);

  if (error || job?.status === 'failed') {
    return <main className="analysis-page"><div className="analysis-shell analysis-shell--error"><button type="button" className="atelier-back" onClick={() => navigate(-1)}><ArrowLeft size={16} /> 返回修改</button><div className="analysis-error"><CircleAlert size={28} /><h1>这次档案没有完成。</h1><p>{error || job?.error || '请回到上一步重新提交。'}</p><button type="button" className="atelier-action" onClick={() => navigate('/passive')}>重新开始</button></div></div></main>;
  }

  return <main className="analysis-page">
    <div className="analysis-shell">
      <header className="analysis-topline"><button type="button" className="atelier-back" onClick={() => navigate(-1)}><ArrowLeft size={16} /> 返回修改</button><span>SCENT ARCHIVE / 01</span></header>
      <section className="analysis-hero">
        <div className="analysis-hero__light" aria-hidden="true" />
        <div className="analysis-hero__content">
          <span className="atelier-eyebrow"><i /> 配方档案体验版</span>
          <h1>正在让线索<br /><em>变成气味。</em></h1>
          <p>这不是聊天过程。系统正把你的输入整理成一份可阅读的香气档案。</p>
        </div>
        <div className="analysis-meter" aria-label={`分析进度 ${job?.progress || 0}%`}>
          <div className="analysis-meter__orbit"><Sparkles size={22} /></div>
          <strong>{String(job?.progress || 0).padStart(2, '0')}<small>%</small></strong>
          <span>{remaining(job?.etaSeconds || 0)}</span>
        </div>
      </section>

      <section className="analysis-flow" aria-live="polite">
        <div className="analysis-flow__head"><span>本次生成进程</span><strong>{current?.detail || '正在启动档案'}</strong></div>
        <div className="analysis-track"><i style={{ width: `${job?.progress || 0}%` }} /></div>
        <ol>
          {(job?.stages || []).map((stage, index) => <li key={stage.id} className={`is-${stage.state}`}><span>{stage.state === 'complete' ? <Check size={13} /> : String(index + 1).padStart(2, '0')}</span><div><strong>{stage.label}</strong><small>{stage.detail}</small></div></li>)}
        </ol>
      </section>

      <footer className="analysis-note"><span>{job?.generation.label || '配方档案体验版'}</span><p>{job?.generation.disclaimer || '当前结果为体验匹配，不代表生产级配方。'}</p></footer>
    </div>
  </main>;
}
