/**
 * 作品示例。
 *
 * 客户要求：创作页底部保留「作品示例」入口。
 *
 * 这个页面不做假的样品 —— 客户明确说过演示里的作品是示例，
 * 正式网站必须用真实数据。所以：
 *   已经有作品 → 直接列出你自己的作品，点开就是完整结果页
 *   还没有作品 → 只讲清楚一件作品长什么样（结构说明），不编造一件作品
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { WorkCard } from '../components/WorkCard';
import { useAuth } from '../lib/auth';

interface WorkCard {
  id: string;
  name: string;
  tagline: string;
  description: string;
  cover?: string | null;
  certificateId: string;
  createdAt: string;
}

/** 一件作品包含什么 —— 和后端真实交付的字段一一对应。 */
const STRUCTURE: Array<{ title: string; text: string }> = [
  { title: '作品名称', text: '这支作品自己的名字，全局唯一，取的时候由系统给，不能改。' },
  { title: '气味描述', text: '一句有画面的短句，加上一段说清前中后怎么变、什么场合用。' },
  { title: '气味画像', text: '这件作品闻起来的特点，比如湿木气息、清透空气、淡淡凉意。' },
  { title: '创作感受', text: 'SUNSHINE 从你写的内容里读到的感受，以及它是怎么变成气味的。' },
  { title: '作品档案', text: '作品编号、创作日期、作品类型和作品指纹。' },
];

export function SamplePage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [works, setWorks] = useState<WorkCard[] | null>(null);

  useEffect(() => {
    if (loading || !user) { setWorks([]); return; }
    fetch('/api/me/assets', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setWorks(d.assets ?? []))
      .catch(() => setWorks([]));
  }, [loading, user]);

  if (loading || works === null) {
    return <AppShell title="作品示例" back><AppLoading /></AppShell>;
  }

  // 有作品就展示真实作品 —— 比任何示例都准
  if (works.length > 0) {
    return (
      <AppShell title="我的作品" back>
        <header className="collection-head">
          <span className="page-eyebrow">THE PERSONAL ARCHIVE</span>
          <h2>每一次，都有自己的气味。</h2>
        </header>
        <p className="sample-lead">
          你已经有 {works.length} 件作品。点开任意一件，看到的就是完整的作品页。
        </p>
        <div className="work-list">
          {works.map((w) => (
            <WorkCard
              key={w.id}
              work={w}
              onOpen={() => navigate(`/app/asset/${w.id}`)}
            />
          ))}
        </div>
        <button
          type="button"
          className="app-btn app-btn--primary app-btn--block"
          onClick={() => navigate('/app/make')}
        >
          <Sparkles size={15} /> 开始新的创作
        </button>
      </AppShell>
    );
  }

  return (
    <AppShell title="作品示例" back>
      <header className="collection-head">
        <span className="page-eyebrow">EXPLORE SUNSHINE</span>
        <h2>一件作品，一份记录。</h2>
      </header>
      <p className="sample-lead">
        你还没有作品，所以这里先讲清楚一件作品里有什么。
        调完第一支之后，这个入口会直接列出你自己的作品。
      </p>

      <ol className="sample-steps">
        {STRUCTURE.map((s, i) => (
          <li key={s.title}>
            <span className="sample-steps__no">{i + 1}</span>
            <div>
              <strong>{s.title}</strong>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="app-hint" style={{ marginTop: 4 }}>
        本次生成一份数字气味作品，目前不包含实体成品。
      </p>

      <button
        type="button"
        className="app-btn app-btn--primary app-btn--block"
        style={{ marginTop: 16 }}
        onClick={() => navigate('/app/make')}
      >
        <Sparkles size={15} /> 去创作一件
      </button>
    </AppShell>
  );
}
