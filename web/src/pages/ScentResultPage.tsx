import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, LockKeyhole, Sparkles } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { AstroReverseCard } from '../components/AstroReverseCard';

interface Recommendation {
  id: string;
  mode: string;
  name: string;
  productLabel: string;
  summary: string;
  story: string;
  sourceSummary: string;
  notes: { top: string[]; heart: string[]; base: string[] };
  signals: string[];
  evidence_refs?: string[];
  createdAt: string;
  formulaStatus: 'locked';
  visual: { imageKey: string };
  generation: { label: string; disclaimer: string };
}

const MODE_LABEL: Record<string, string> = { passive: '线索调香', description: '感受调香', formula: '专业配方' };

export function ScentResultPage() {
  const navigate = useNavigate();
  const { recommendationId } = useParams();
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!recommendationId) return;
    fetch(`/api/scent/recommendations/${encodeURIComponent(recommendationId)}`).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '气味档案不存在');
      setRecommendation(data.recommendation);
    }).catch((err) => setError(err?.message || '气味档案暂时无法读取'));
  }, [recommendationId]);

  if (error) return <main className="result-page-v2 result-page-v2--empty"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回</button><div><CircleAlert size={27} /><h1>这份档案没有找到。</h1><p>{error}</p><button type="button" className="atelier-action" onClick={() => navigate('/passive')}>重新开始</button></div></main>;
  if (!recommendation) return <main className="result-page-v2 result-page-v2--empty"><div className="result-loading-v2"><Sparkles size={22} /><span>正在打开气味档案</span></div></main>;
  return <main className="result-page-v2">
    <header className="result-page-v2__nav"><button type="button" className="atelier-back" onClick={() => navigate(recommendation.mode === 'description' ? '/requirement' : '/passive')}><ArrowLeft size={16} /> 修改线索</button><span>{MODE_LABEL[recommendation.mode] || '气味档案'} / RESULT</span></header>
    <section className="result-cover">
      <div className="result-cover__photo" aria-hidden="true" />
      <div className="result-cover__shade" aria-hidden="true" />
      <div className="result-cover__content"><span className="atelier-eyebrow"><i /> 你的气味档案</span><h1>{recommendation.name}</h1><strong>{recommendation.productLabel}</strong><p>{recommendation.summary}</p><div><span>ARCHIVE NO.</span><b>{recommendation.id.slice(-8).toUpperCase()}</b></div></div>
      <div className="result-cover__stamp"><Check size={17} /><span>档案<br />已生成</span></div>
    </section>
    <section className="result-story"><span>THE SCENT</span><p>{recommendation.story}</p><div className="result-signals-v2">{recommendation.signals.map((signal) => <em key={signal}>{signal}</em>)}</div></section>
    <section className="result-structure"><div className="result-section-title"><span>01</span><div><small>SCENT STRUCTURE</small><h2>气味如何展开</h2></div></div><div className="result-notes-v2"><div><span>前调</span><strong>{recommendation.notes.top.join(' · ')}</strong></div><div><span>中调</span><strong>{recommendation.notes.heart.join(' · ')}</strong></div><div><span>后调</span><strong>{recommendation.notes.base.join(' · ')}</strong></div></div></section>
    {recommendation.evidence_refs && recommendation.evidence_refs.length > 0 && (
      <section className="result-story">
        <span>WHY THIS SCENT · 香调依据</span>
        <ul className="ss-evidence-refs">
          {recommendation.evidence_refs.map((ref, idx) => <li key={idx}>{ref}</li>)}
        </ul>
      </section>
    )}
    <AstroReverseCard scentName={recommendation.name} scentSignals={recommendation.signals} />
    <section className="result-formula result-formula--locked"><div className="result-formula__locked"><span>02</span><div><small>FORMULA IS LOCKED</small><h2>完整配方已锁定</h2><p>名称、原料与比例会在订单人工核款并放行后解锁，不在气味结果页展示。</p></div><LockKeyhole size={22} /></div></section>
    <section className="result-origin"><span>本次线索</span><p>{recommendation.sourceSummary}</p><small>{recommendation.generation.label} · 当前为配方预售体验结果</small></section>
    <section className="result-purchase"><div><span>想把它留给自己？</span><p>创建一份 ¥5.00 的专属配方预售订单，企业微信人工核款后可在站内查看完整交付稿。</p></div><button type="button" className="atelier-action" onClick={() => navigate(`/pay?recommendation_id=${encodeURIComponent(recommendation.id)}`)}>锁定配方 <ArrowRight size={17} /></button></section>
    <footer className="result-footer-v2"><span>{recommendation.generation.disclaimer}</span><span>{new Date(recommendation.createdAt).toLocaleString('zh-CN')}</span></footer>
  </main>;
}
