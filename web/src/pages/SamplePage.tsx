/**
 * 作品示例页（V1.1 精选完整体验版）。
 *
 * 顶部呈现 3 支可直接点击的精选完整样例作品（PRESET-01 白茶清欢、PRESET-05 雨后松林、PRESET-07 冬夜壁炉琥珀），
 * 点击任意一张即可进入完整作品档案页（24D 雷达、三阶香调、写给你的此刻、星座五行契合、规格凭证与分享名片）；
 * 下方保留简洁的作品结构说明、已有真实作品入口与「去创作一件」引导按钮。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';

import { AppShell, AppLoading } from '../components/AppShell';
import { WorkCard } from '../components/WorkCard';
import { useAuth } from '../lib/auth';
import { rememberDemoWork } from '../lib/demo-engine';
import { PRESET_SCENTS_PUBLIC, type PresetScentPublic } from '../lib/preset-scents';
import type { Work } from './AssetPage';
import { DIMENSIONS, type Band, type Dimension, type Feeling24D } from '../lib/dimensions';

interface WorkSummary {
  id: string;
  name: string;
  tagline: string;
  description: string;
  cover?: string | null;
  certificateId: string;
  createdAt: string;
}

const FEATURED_SAMPLE_SPECS: Array<{
  presetId: string;
  sceneLabel: string;
  samplePrompt: string;
  sampleQuote: string;
  sampleSource: string;
  sampleTranslation: string;
  sampleInsight: string;
  empathyEvidence: Array<{
    dim: Dimension;
    sourceId: string;
    observation: string;
    why: string;
  }>;
}> = [
  {
    presetId: 'PRESET-01',
    sceneLabel: '窗边独处 · 清透白茶',
    samplePrompt: '傍晚收完电脑坐在书桌前，窗外天色刚沉下来，想把脑袋里吵了一整天的声音关掉，留一点干净微凉的茶气。',
    sampleQuote: '想把脑袋里吵了一整天的声音关掉，留一点干净微凉的茶气',
    sampleSource: '收完电脑坐在书桌前，窗外天色刚沉下来，想把吵了一整天的声音关掉，留半小时只属于自己的空白。',
    sampleTranslation: '前调白毫银针与晨露先替你把空气滤干净，尾调浅色雪松和洁净白麝香轻轻收住，不抢戏，也让你慢慢松下来。',
    sampleInsight: '收完电脑坐在书桌前，窗外天色刚沉下来，吵了一整天的声音终于可以关掉了。这支香先用白毫银针和一点晨露把空气滤干净，随后沉进浅色雪松与白麝香里，不甜不腻，放在桌角刚好陪你把今晚留白。',
    empathyEvidence: [
      { dim: 'transparency', sourceId: 'text', observation: '「把脑袋里吵了一整天的声音关掉」', why: '需要高通透、低负担的白毫银针与绿佛手柑拉开清爽留白' },
      { dim: 'calmness', sourceId: 'text', observation: '「傍晚收完电脑坐在书桌前」', why: '以鼠尾草与浅色雪松稳住心绪，不甜不腻、久闻不累' },
      { dim: 'softness', sourceId: 'text', observation: '「留一点干净微凉的茶气」', why: '洁净白麝香收尾，贴近日常呼吸感' },
    ],
  },
  {
    presetId: 'PRESET-05',
    sceneLabel: '雨后山野 · 湿润松林',
    samplePrompt: '刚下完一场雷阵雨，推开阳台门闻到潮湿的泥土和树叶味，突然很想逃去没有消息提示音的山里发呆。',
    sampleQuote: '突然很想逃去没有消息提示音的山里发呆',
    sampleSource: '刚下完雷阵雨推开阳台门，潮湿泥土和树叶味涌进来，连轴转的日常里很想躲进没有消息提示音的山里发会儿呆。',
    sampleTranslation: '冷压松针与湿润青苔先把雨后绿意推到鼻尖，后调大西洋雪松和潮湿岩兰草稳稳托住呼吸，像把一小片刚洗过雨的森林搬回房间。',
    sampleInsight: '雷阵雨刚停，推开阳台门就是潮湿的泥土和树叶味，连轴转的日子里确实该躲去没有提示音的地方发会儿呆。冷压松针和青苔先把雨后的凉绿铺开，尾调落进大西洋雪松与湿润岩兰草，呼吸一下子就沉下来了。',
    empathyEvidence: [
      { dim: 'greenness', sourceId: 'text', observation: '「潮湿的泥土和树叶味」', why: '冷压松针、碾碎松叶与青苔还原雨后山野的鲜活绿意' },
      { dim: 'wetness', sourceId: 'text', observation: '「刚下完一场雷阵雨」', why: '雨后潮气叠加微凉水雾感，让空气瞬间降温沉静' },
      { dim: 'woodiness', sourceId: 'text', observation: '「想逃去没有消息提示音的山里」', why: '大西洋雪松与岩兰草构筑深邃木质屏障，隔绝外界喧闹' },
    ],
  },
  {
    presetId: 'PRESET-07',
    sceneLabel: '冬夜炉火 · 暖木琥珀',
    samplePrompt: '降温后的深夜一个人窝在沙发看老电影，外面风很大，希望屋里有一点像烤木头和毛毯那样让人安心的暖意。',
    sampleQuote: '希望屋里有一点像烤木头和毛毯那样让人安心的暖意',
    sampleSource: '降温后的深夜窝在沙发看老电影，外面风很大，屋里正缺一点像烤木头和厚毛毯那样踏实的暖意。',
    sampleTranslation: '微微烘烤过的雪松烟韵与烤栗子先暖热空气，底层的琥珀树脂和安息香慢慢贴近，越夜越沉稳。',
    sampleInsight: '降温后的深夜窝在沙发看老电影，窗外风很大，屋里正缺一点像烤木头和厚毛毯那样踏实的暖意。烤过的雪松木与栗子香先把空气烘暖，底层琥珀树脂和安息香慢慢贴近，不张扬，越到夜深越让人安心。',
    empathyEvidence: [
      { dim: 'warmth', sourceId: 'text', observation: '「降温后的深夜一个人窝在沙发」', why: '炙烤雪松与琥珀树脂释放温润炉火暖意' },
      { dim: 'richness', sourceId: 'text', observation: '「像烤木头和毛毯那样让人安心」', why: '烟熏愈创木与安息香增加厚实包裹感，驱散冬夜寒意' },
      { dim: 'intimacy', sourceId: 'text', observation: '「看老电影」', why: '低刺激、偏贴肤的香草木质尾韵适合独处长久陪伴' },
    ],
  },
];

const STRUCTURE: Array<{ title: string; text: string }> = [
  { title: '写给你的此刻', text: '从照片光线与文字停顿出发，完整呈现「你的线索 → 情绪洞察 → 香调回应」。' },
  { title: '24 维气味雷达', text: '直观呈现冷暖、干湿、明暗、清透、木质等 24 维气味坐标与三阶香调结构。' },
  { title: '星座五行与名片', text: '结合生日解读气场契合度，支持一键生成并保存「专属气味手账名片」PNG。' },
  { title: '规格与取香凭证', text: '附带 10ml / 30ml / 50ml 参考规格与摊位核对编号，底层配方克重严格封存。' },
];

function buildSampleWork(
  preset: PresetScentPublic,
  spec: typeof FEATURED_SAMPLE_SPECS[number],
): Work {
  const feeling24D = {} as Feeling24D;
  for (const d of DIMENSIONS) {
    feeling24D[d] = (preset.feeling_24d[d] as Band | undefined) ?? 'MEDIUM';
  }
  const nowIso = new Date().toISOString();
  return {
    id: `demo_sample_${preset.preset_id.toLowerCase()}`,
    name: preset.name,
    tagline: `${preset.scent_family} · ${preset.moods.join(' / ')}`,
    description: spec.sampleInsight,
    cover: '/assets/covers/cover-01.svg',
    certificateId: `SAMPLE-${preset.preset_id}`,
    fingerprint: `SMP${preset.preset_id.replace('-', '')}V11`,
    feelingProfile: [
      { label: preset.scent_family, high: preset.moods, low: ['甜腻'], intensity: 0.85 },
    ],
    interpretation: {
      feelings: preset.moods,
      quote: spec.sampleQuote,
      source: spec.sampleSource,
      translation: spec.sampleTranslation,
      generatedBy: 'model',
    },
    sourceText: spec.samplePrompt,
    createdAt: nowIso,
    isOwner: false,
    feeling24D,
    feelingOrigins: Object.fromEntries(spec.empathyEvidence.map((e) => [e.dim, 'INFERRED'])),
    dimensionEvidence: spec.empathyEvidence.map((e) => ({
      dimension: e.dim,
      band: feeling24D[e.dim],
      sourceId: e.sourceId,
      observation: e.observation,
      why: e.why,
      evidenceType: 'TEXT_EXCERPT' as const,
      scope: 'INFERRED',
    })),
    inputSources: [{ sourceId: 'text', kind: 'TEXT', name: '样例灵感手记' }],
    materialRoles: [
      { role: 'CORE', participation: 'MAIN', supportsDimensions: spec.empathyEvidence.slice(0, 2).map((e) => e.dim) },
      { role: 'BRIDGE', participation: 'SECONDARY', supportsDimensions: spec.empathyEvidence.slice(1).map((e) => e.dim) },
      { role: 'BASE_SUPPORT', participation: 'SECONDARY', supportsDimensions: spec.empathyEvidence.slice(-1).map((e) => e.dim) },
    ],
    structureSummary: { CORE: 2, BRIDGE: 2, BASE_SUPPORT: 2 },
    evidence_refs: preset.evidence_refs,
    evidenceStatus: 'COMPLETE',
  };
}

export function SamplePage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [mine, setMine] = useState<WorkSummary[] | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setMine([]); return; }
    fetch('/api/app/assets', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { assets: [] }))
      .then((d) => setMine((d.assets as WorkSummary[]) ?? []))
      .catch(() => setMine([]));
  }, [authLoading, user]);

  const featuredSamples = FEATURED_SAMPLE_SPECS
    .map((spec) => {
      const preset = PRESET_SCENTS_PUBLIC.find((p) => p.preset_id === spec.presetId);
      return preset ? { preset, spec } : null;
    })
    .filter((x): x is { preset: PresetScentPublic; spec: typeof FEATURED_SAMPLE_SPECS[number] } => Boolean(x));

  const openSampleArchive = (
    preset: PresetScentPublic,
    spec: typeof FEATURED_SAMPLE_SPECS[number],
  ) => {
    const work = buildSampleWork(preset, spec);
    rememberDemoWork(work);
    navigate(`/app/asset/${encodeURIComponent(work.id)}`);
  };

  return (
    <AppShell title="作品示例" back>
      <div className="sample-page" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {/* 顶部 3 支可点击的精选完整样例作品 */}
        <section>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#1F4432', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={16} /> 3 支精选完整样例（点开直接体验全档案）
            </h2>
            <span style={{ fontSize: 12, color: '#787166' }}>含 24D 雷达 · 情绪解读 · 星盘 · 分享名片</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: 14,
            }}
          >
            {featuredSamples.map(({ preset, spec }) => (
              <button
                key={preset.preset_id}
                type="button"
                onClick={() => openSampleArchive(preset, spec)}
                style={{
                  textAlign: 'left',
                  border: '1px solid rgba(31, 68, 50, 0.14)',
                  borderRadius: 18,
                  overflow: 'hidden',
                  background: '#FFFFFF',
                  padding: 0,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: '0 8px 22px rgba(24, 38, 30, 0.06)',
                }}
              >
                <div
                  style={{
                    background: preset.gradient,
                    padding: '18px 16px 14px',
                    color: '#FAF8F4',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.14)',
                        color: preset.accent,
                        fontWeight: 600,
                      }}
                    >
                      {preset.preset_id} · {preset.scent_family}
                    </span>
                    <span style={{ fontSize: 12, color: '#F3DC9B', fontWeight: 600 }}>
                      {preset.starting_price_text}
                    </span>
                  </div>
                  <h3 style={{ margin: '0 0 4px', fontSize: 19, fontWeight: 700 }}>{preset.name}</h3>
                  <p style={{ margin: 0, fontSize: 12, opacity: 0.85 }}>{spec.sceneLabel}</p>
                </div>

                <div style={{ padding: '14px 15px 15px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#3E3A34' }}>
                    “{spec.sampleQuote}”
                  </p>
                  <div style={{ fontSize: 12, color: '#6E685E', lineHeight: 1.5 }}>
                    <div>前调：{preset.notes_pyramid.top}</div>
                    <div>后调：{preset.notes_pyramid.base}</div>
                  </div>
                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 10,
                      borderTop: '1px dashed rgba(31, 68, 50, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      color: '#1F4432',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    <span>打开完整气味档案</span>
                    <ArrowRight size={15} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 若当前登录用户已有真实作品，列在下方 */}
        {authLoading || mine === null ? (
          <AppLoading label="读取你的作品" />
        ) : mine.length > 0 ? (
          <section>
            <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700, color: '#1F4432' }}>你已创作的真实作品</h2>
            <div className="work-list">
              {mine.map((w) => (
                <WorkCard key={w.id} work={w} onOpen={() => navigate(`/app/asset/${w.id}`)} />
              ))}
            </div>
          </section>
        ) : null}

        {/* 简洁作品结构说明 + 去创作一件 */}
        <section className="sample-structure" style={{ background: '#FFFFFF', borderRadius: 18, padding: 18, border: '1px solid rgba(31, 68, 50, 0.10)' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700, color: '#1F4432' }}>
            每一件正式作品都会交付什么？
          </h2>
          <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            {STRUCTURE.map((s) => (
              <div key={s.title} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                <strong style={{ fontSize: 13.5, color: '#1F4432', minWidth: 92 }}>{s.title}</strong>
                <span style={{ fontSize: 13, color: '#5A544A', lineHeight: 1.55 }}>{s.text}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="app-btn app-btn--primary"
              onClick={() => navigate('/app/make')}
            >
              <Sparkles size={15} /> 去创作一件属于我的香
            </button>
            <button
              type="button"
              className="app-btn app-btn--ghost"
              onClick={() => navigate('/app/market')}
            >
              逛逛 18 支成品香市集
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
