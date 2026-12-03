import { useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { issueCertificate, stashAsset } from '../lib/engine';

const MOODS = ['清醒', '放松', '温暖', '浪漫', '笃定', '克制'];
const LIKES = ['绿意', '茶感', '木质', '柑橘', '白花', '雨后空气', '纸张', '果香'];
const DISLIKES = ['过甜', '浓烈脂粉', '辛辣', '动物感', '太皂', '太像香水店'];

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** 把表单合成一段自然语言描述 —— 模型的输入是文字，不是结构化字段。 */
function composeDescription(
  description: string,
  mood: string[],
  liked: string[],
  disliked: string[],
): string {
  const parts: string[] = [];
  if (description.trim()) parts.push(description.trim());
  if (mood.length) parts.push(`此刻想要的感受：${mood.join('、')}。`);
  if (liked.length) parts.push(`希望靠近的气味：${liked.join('、')}。`);
  if (disliked.length) parts.push(`希望避开：${disliked.join('、')}。`);
  return parts.join('\n');
}

export function RequirementInputPage() {
  const navigate = useNavigate();
  const [description, setDescription] = useState('');
  const [mood, setMood] = useState<string[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [disliked, setDisliked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!description.trim() && !mood.length && !liked.length) { setError('请至少留下一句感受或一个偏好'); return; }
    setBusy(true); setError('');
    try {
      const text = composeDescription(description, mood, liked, disliked);
      const asset = await issueCertificate({ text });
      stashAsset(asset);
      navigate(`/certificate/${encodeURIComponent(asset.certificate.certificateId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '暂时无法生成气味凭证');
      setBusy(false);
    }
  };

  return <main className="intake-page requirement-page">
    <header className="intake-page__header"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回</button><span>02 / 感受调香</span></header>
    <section className="intake-page__intro"><span className="atelier-eyebrow"><i /> FROM WHAT YOU FEEL</span><h1>不用说对，<br /><em>只要说得像你。</em></h1><p>不需要使用专业香水词。写下一个场景、一种距离感，或者此刻不想闻到什么。</p></section>
    <section className="requirement-sheet">
      <label className="requirement-writing"><span>这一刻，你想靠近什么气味？</span><textarea maxLength={1200} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="例如：傍晚回到家，窗外还在下雨。想要一点木头和热茶的气味，让房间安静下来。" /><small>{description.length} / 1200</small></label>
      <div className="requirement-group"><span>此刻的感觉 <small>可多选</small></span><div>{MOODS.map((item) => <button type="button" key={item} className={mood.includes(item) ? 'is-selected' : ''} onClick={() => setMood(toggle(mood, item))}>{item}</button>)}</div></div>
      <div className="requirement-group"><span>可以靠近 <small>可多选</small></span><div>{LIKES.map((item) => <button type="button" key={item} className={liked.includes(item) ? 'is-selected' : ''} onClick={() => setLiked(toggle(liked, item))}>{item}</button>)}</div></div>
      <div className="requirement-group requirement-group--quiet"><span>希望避开 <small>可多选</small></span><div>{DISLIKES.map((item) => <button type="button" key={item} className={disliked.includes(item) ? 'is-selected' : ''} onClick={() => setDisliked(toggle(disliked, item))}>{item}</button>)}</div></div>
      {error && <p className="intake-error">{error}</p>}
      <footer><p>将以你的感受签一份气味凭证 · 配方内容不随凭证交付</p><button type="button" className="atelier-action" onClick={submit} disabled={busy}>{busy ? '正在生成' : '开始整理'} {busy ? <Loader2 size={17} className="spin" /> : <ArrowRight size={17} />}</button></footer>
    </section>
  </main>;
}
