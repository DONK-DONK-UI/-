import { useEffect, useRef } from 'react';
import { ArrowUpRight, Search, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

const ROUTES = [
  {
    to: '/passive',
    number: '01',
    title: '以线索调香',
    en: 'FROM WHAT YOU CARRY',
    text: '上传一张图或一份文件，也可以加入生肖、出生信息、五行与一句话。',
    badge: '推荐开始',
  },
  {
    to: '/requirement',
    number: '02',
    title: '以感受调香',
    en: 'FROM WHAT YOU FEEL',
    text: '不需要懂香。把此刻想靠近的场景、情绪和距离感说出来。',
    badge: '感受描述',
  },
  {
    to: '/formula',
    number: '03',
    title: '以配方调香',
    en: 'FOR THE CURIOUS',
    text: '专业配方编辑与配方市场仍在准备中，先查看资料库预览。',
    badge: '即将开放',
  },
];

function useScentMotes() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    type Mote = { x: number; y: number; radius: number; vx: number; vy: number; life: number; maxLife: number; warm: boolean };
    const motes: Mote[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let lastScrollEmit = 0;
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const emit = (x: number, y: number, count = 4) => {
      for (let index = 0; index < count; index += 1) {
        if (motes.length > 72) motes.shift();
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.14 + Math.random() * 0.42;
        motes.push({ x, y, radius: 0.7 + Math.random() * 1.8, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.15, life: 0, maxLife: 38 + Math.random() * 42, warm: Math.random() > 0.45 });
      }
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      motes.forEach((mote) => {
        mote.life += 1;
        mote.x += mote.vx;
        mote.y += mote.vy;
        mote.vy -= 0.003;
        const alpha = (1 - mote.life / mote.maxLife) * 0.48;
        context.beginPath();
        context.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
        context.fillStyle = mote.warm ? `rgba(235, 191, 101, ${alpha})` : `rgba(221, 235, 209, ${alpha * 0.9})`;
        context.fill();
      });
      for (let index = motes.length - 1; index >= 0; index -= 1) if (motes[index].life >= motes[index].maxLife) motes.splice(index, 1);
      frame = window.requestAnimationFrame(draw);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.buttons === 0) return;
      emit(event.clientX, event.clientY, event.pointerType === 'touch' ? 5 : 3);
    };
    const onScroll = () => {
      const current = Date.now();
      if (current - lastScrollEmit < 160) return;
      lastScrollEmit = current;
      emit(width * (0.25 + Math.random() * 0.5), height * 0.72, 2);
    };
    resize();
    draw();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, []);
  return canvasRef;
}

export function HomePage() {
  const navigate = useNavigate();
  const canvasRef = useScentMotes();
  return <main className="atelier-home">
    <div className="atelier-home__photo" aria-hidden="true" />
    <div className="atelier-home__veil" aria-hidden="true" />
    <canvas className="atelier-home__motes" ref={canvasRef} aria-hidden="true" />
    <div className="atelier-home__content">
      <header className="atelier-home__nav">
        <Link to="/" className="atelier-wordmark"><img src="/brand/logo-mark-white.svg" alt="" /><span>阳光调香师</span></Link>
        <div className="atelier-home__nav-actions"><Link to="/orders" className="atelier-home__orders"><Search size={14} /> 查询订单</Link><span className="atelier-home__edition">SCENT ARCHIVE<br />2026</span></div>
      </header>

      <section className="atelier-home__hero">
        <span className="atelier-eyebrow"><i /> 一份属于你的香气档案</span>
        <h1>让一件小事，<br /><em>慢慢长成气味。</em></h1>
        <p>从随手的一张图、出生时的意象，或一句说不清的感觉开始。我们将它整理成一份可带走的香水档案。</p>
        <div className="atelier-home__hero-note"><Sparkles size={14} /><span>轻触与滑动，会留下短暂的香气轨迹</span></div>
      </section>

      <section className="atelier-paths" aria-label="选择调香方式">
        <div className="atelier-paths__intro"><span>CHOOSE A WAY IN</span><p>从你最容易说出的那一部分开始。</p></div>
        <div className="atelier-paths__list">
          {ROUTES.map((route) => <button type="button" key={route.to} className="atelier-path" onClick={() => navigate(route.to)}>
            <span className="atelier-path__number">{route.number}</span>
            <div><small>{route.en}</small><strong>{route.title}</strong><p>{route.text}</p></div>
            <span className="atelier-path__side"><em>{route.badge}</em><ArrowUpRight size={18} /></span>
          </button>)}
        </div>
      </section>

      <footer className="atelier-home__footer"><span>阳光调香师</span><span>专属配方预售 · 人工核款放行</span></footer>
    </div>
  </main>;
}
