import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, FileText, ImagePlus, Loader2, MapPin, Orbit, Upload, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { DatePicker } from '../components/DatePicker';

import { fileToBase64, issueCertificate, stashAsset } from '../lib/engine';

type SourceId = 'material' | 'oriental' | 'scene' | 'text';

const SOURCES: Array<{ id: SourceId; label: string; caption: string; icon: typeof ImagePlus }> = [
  { id: 'material', label: '图片或文件', caption: '从一件真实的素材开始', icon: ImagePlus },
  { id: 'oriental', label: '生肖与五行', caption: '从文化意象开始', icon: Orbit },
  { id: 'scene', label: '地点与时间', caption: '从发生的场景开始', icon: MapPin },
  { id: 'text', label: '补充一句话', caption: '从你记得的片段开始', icon: FileText },
];

const ZODIACS = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
const ELEMENTS = ['木', '火', '土', '金', '水'];

function readText(file: File) {
  return new Promise<string>((resolve) => {
    if (!file.type.startsWith('text/') && !/\.(txt|md|json)$/i.test(file.name)) return resolve('');
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').slice(0, 6000));
    reader.onerror = () => resolve('');
    reader.readAsText(file);
  });
}

/** 把各来源的结构化字段合成一段自然语言，交给模型解译成感觉。 */
function composeDescription(input: {
  source: SourceId;
  zodiac: string; birthDate: string; birthHour: string; element: string;
  location: string; season: string; description: string; fileText: string;
}): string {
  const parts: string[] = [];
  if (input.description.trim()) parts.push(input.description.trim());
  if (input.fileText.trim()) parts.push(`素材文本：${input.fileText.trim().slice(0, 1200)}`);
  const oriental: string[] = [];
  if (input.zodiac) oriental.push(`生肖${input.zodiac}`);
  if (input.element) oriental.push(`五行${input.element}`);
  if (input.birthDate) oriental.push(`出生日期${input.birthDate}`);
  if (input.birthHour) oriental.push(input.birthHour);
  if (oriental.length) parts.push(`文化意象：${oriental.join('、')}。`);
  const scene: string[] = [];
  if (input.location) scene.push(`地点：${input.location}`);
  if (input.season) scene.push(`季节：${input.season}`);
  if (scene.length) parts.push(`${scene.join('，')}。`);
  return parts.join('\n');
}

export function PassiveInputPage() {
  const navigate = useNavigate();
  const [source, setSource] = useState<SourceId>('material');
  const [file, setFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [fileText, setFileText] = useState('');
  const [zodiac, setZodiac] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthHour, setBirthHour] = useState('');
  const [element, setElement] = useState('');
  const [location, setLocation] = useState('');
  const [season, setSeason] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useMemo(() => SOURCES.find((item) => item.id === source) || SOURCES[0], [source]);

  const handleFile = async (next: File) => {
    if (next.size > 12 * 1024 * 1024) { setError('文件大小不能超过 12MB'); return; }
    setFile(next); setError(''); setFileText(await readText(next));
    if (next.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setImagePreview(String(reader.result || ''));
      reader.readAsDataURL(next);
    } else setImagePreview('');
  };

  const submit = async () => {
    const hasInput = Boolean(file || zodiac || birthDate || birthHour || element || location || description.trim());
    if (!hasInput) { setError('请先留下一项线索'); return; }
    setBusy(true); setError('');
    try {
      const text = composeDescription({
        source, zodiac, birthDate, birthHour, element, location, season, description, fileText,
      });
      // 图片走多模态解译；其余来源走文字解译
      const isImage = Boolean(file && file.type.startsWith('image/'));
      const imageBase64 = isImage && file ? await fileToBase64(file) : undefined;
      const asset = await issueCertificate({ text, imageBase64 });
      stashAsset(asset);
      navigate(`/certificate/${encodeURIComponent(asset.certificate.certificateId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '暂时无法生成气味凭证');
      setBusy(false);
    }
  };

  return <main className="intake-page">
    <header className="intake-page__header"><button type="button" className="atelier-back" onClick={() => navigate('/')}><ArrowLeft size={16} /> 返回</button><span>01 / 线索调香</span></header>
    <section className="intake-page__intro"><span className="atelier-eyebrow"><i /> FROM WHAT YOU CARRY</span><h1>把你手边的<br /><em>一件事交给气味。</em></h1><p>素材不需要完整。它可以是一张照片、出生时的意象、一个地点，或一句还没说清的记忆。</p></section>
    <section className="intake-selector" aria-label="选择输入方式">{SOURCES.map((item) => { const Icon = item.icon; return <button type="button" key={item.id} className={source === item.id ? 'is-active' : ''} onClick={() => { setSource(item.id); setError(''); }}><span><Icon size={17} /></span><div><strong>{item.label}</strong><small>{item.caption}</small></div></button>; })}</section>
    <section className="intake-card">
      <div className="intake-card__head"><div><span>{String(SOURCES.findIndex((item) => item.id === source) + 1).padStart(2, '0')}</span><h2>{active.label}</h2></div><small>{active.caption}</small></div>
      {source === 'material' && <div className="intake-content"><label className={`intake-dropzone ${file ? 'has-file' : ''}`}><input type="file" accept="image/*,.txt,.md,.json,.pdf" onChange={(event) => { const next = event.target.files?.[0]; if (next) void handleFile(next); }} />{imagePreview ? <img src={imagePreview} alt="已选择的素材" /> : <Upload size={24} />}<strong>{file ? file.name : '选择一份素材'}</strong><small>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · 已收录` : '图片、文本或 PDF · 最大 12MB'}</small></label>{file && <button type="button" className="intake-clear" onClick={() => { setFile(null); setImagePreview(''); setFileText(''); }}><X size={15} /> 移除素材</button>}<p className="intake-help">图片会由视觉模型转译成气味印象；文本文件会读取其中内容作为线索。</p></div>}
      {source === 'oriental' && <div className="intake-content"><label className="intake-label">生肖 <small>可选</small></label><div className="intake-zodiac">{ZODIACS.map((item) => <button type="button" key={item} className={zodiac === item ? 'is-selected' : ''} onClick={() => setZodiac(item)}>{item}</button>)}</div><div className="intake-fields"><div className="intake-date"><span>出生日期 <small>可选</small></span><DatePicker block clearable startView="year" value={birthDate} onChange={setBirthDate} placeholder="选择日期" ariaLabel="出生日期" /></div><label><span>出生时辰 <small>可选</small></span><select value={birthHour} onChange={(event) => setBirthHour(event.target.value)}><option value="">不指定</option>{['子时', '丑时', '寅时', '卯时', '辰时', '巳时', '午时', '未时', '申时', '酉时', '戌时', '亥时'].map((item) => <option key={item}>{item}</option>)}</select></label></div><label className="intake-label">五行意象 <small>可选</small></label><div className="intake-elements">{ELEMENTS.map((item) => <button type="button" key={item} className={element === item ? 'is-selected' : ''} onClick={() => setElement(element === item ? '' : item)}>{item}</button>)}</div><p className="intake-help">这些内容只作为文化与叙事意象，不会用于命理、健康或人生结论。</p></div>}
      {source === 'scene' && <div className="intake-content"><div className="intake-fields"><label><span>地点</span><input placeholder="例如：杭州西湖、旧书店、海边" value={location} onChange={(event) => setLocation(event.target.value)} /></label><label><span>季节</span><select value={season} onChange={(event) => setSeason(event.target.value)}><option value="">不指定</option>{['春', '夏', '秋', '冬'].map((item) => <option key={item}>{item}</option>)}</select></label></div><p className="intake-help">地点和季节仅用于提取场景氛围，不会请求设备定位。</p></div>}
      {source === 'text' && <div className="intake-content"><label className="intake-label">留下一段片段</label><textarea maxLength={1200} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="例如：下雨天走进一间有木头和茶香的房间，希望它安静、干净，不要太甜。" /><div className="intake-count">{description.length} / 1200</div></div>}
      {error && <p className="intake-error">{error}</p>}
      <footer className="intake-card__foot"><p>约需 3-15 秒完成感觉转译与凭证签发</p><button type="button" className="atelier-action" onClick={submit} disabled={busy}>{busy ? '正在生成' : '开始整理'} {busy ? <Loader2 size={17} className="spin" /> : <ArrowRight size={17} />}</button></footer>
    </section>
  </main>;
}
