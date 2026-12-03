import { ArrowLeft, Beaker, LockKeyhole, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function FormulaInputPage() {
  const navigate = useNavigate();
  return <main className="studio-page formula-preview-page">
    <header className="studio-nav"><button type="button" className="studio-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回入口</button><div className="studio-route"><span>03</span><i /><strong>FORMULA INPUT</strong></div><div className="studio-nav__status"><LockKeyhole size={14} /> 预览模式</div></header>
    <section className="formula-preview-hero"><div className="formula-preview-hero__mark"><Beaker size={24} /></div><span className="studio-eyebrow">B 路 · 专业配方式</span><h1>让每一滴，<br /><em>都有它的比例。</em></h1><p>专业配方输入会开放原料库、比例校验和批次留档。当前版本先完成图片、文字和文化意象的快速调香流程。</p><button type="button" className="studio-ghost-button" onClick={() => navigate('/passive')}><Sparkles size={15} /> 先用快速调香</button></section>
    <section className="formula-preview-grid"><div><span>01</span><strong>原料库</strong><p>常用原料、气味家族和供应批次。</p></div><div><span>02</span><strong>比例校验</strong><p>浓度、安全范围与总量自动核对。</p></div><div><span>03</span><strong>配方转手</strong><p>市场交易能力将在后续版本开启。</p></div></section>
  </main>;
}
