/**
 * 调香 —— App 的主页面。
 *
 * 版式照客户演示站（sunshine-preview-20261006）落地，链路不变：
 *   输入 → /api/app/make（真实调香） → 订单 → 支付 → 作品
 *
 * 页面结构
 * --------
 *   模式切换（被动式 / 主动式，默认被动式）
 *   「把你的生活线索，变成属于你的气味作品。」
 *   「获得气味名称、气味描述、创作感受、气味画像和作品记录。当前为数字作品。」
 *   被动式：「你想把什么变成香？」+ 输入框
 *   加点线索：时间 / 地点 / 天气 / 心情（点开面板，选完显示在按钮上）
 *   添加更多创作线索（可选）→ 场合 / 季节 / 穿搭 / 生日 / 生辰八字 / MBTI / 星座 / 幸运色
 *   图片或文件（可选）
 *   作品示例 / 价格与交付 / 资料说明 / 帮助
 *   吸底按钮：「开始调香 · ¥x」，上方一句交付说明
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight, Building2, Camera, ChevronDown, Compass, Eye, Loader2, Paperclip, PenLine,
  Sparkles, UserRound, X,
} from 'lucide-react';

import { AppShell } from '../components/AppShell';
import { ScentWishModal } from '../components/ScentWishModal';
import { PRESET_SCENTS_PUBLIC, matchPresetByFeeling, type PresetScentPublic } from '../lib/preset-scents';
import { ModeHint, ModeSwitch, type ScentMode, type ModeDef } from '../components/ModeSwitch';
import { resolveGenMood, type GenMood } from '../lib/gen-mood';
import { Generating } from '../components/v2/Generating';
import { isDemo } from '../lib/demo-mode';
import { demoCompose, demoPreview, rememberDemoWork, type DemoInput } from '../lib/demo-engine';
import { pickWords } from '../lib/scent-lexicon';
import type { Work } from './AssetPage';
import { CorrectionSheet, EvidenceList, FeelingRadar, GroupBands } from '../components/v2/ScentReport';
import { DIM_CN, bandOf, cleanFeeling, highDims, knownCount, type Band, type Dimension, type Evidence, type Feeling24D } from '../lib/dimensions';
import { CluePicker } from '../components/CluePicker';
import {
  ActiveForm, EMPTY_ACTIVE, activeFilled, composeActiveText,
  type ActiveFields,
} from '../components/ActiveForm';
import { useSurveyStatus } from '../lib/use-survey-status';
import { useAuth } from '../lib/auth';
import {
  COMMON_CLUES, MORE_CLUES, clueCount, clueDisplay, mergeClues, getLocation,
  locateByCoords, locateByIp, localDateTime, placeWord, seasonNow, weatherDetail,
  type ClueDef, type ClueValues,
} from '../lib/clues';
import {
  MAX_IMAGES, MAX_OTHERS, IMAGE_ACCEPT, addFiles, humanSize,
  kindLabel, remaining, toPayload, type Attachment,
} from '../lib/attachments';
import { blockDraftWrites, clearMakeDraft, loadMakeDraft, resumeDraftWrites, saveMakeDraft, type MakeDraft, type DraftSaveStatus } from '../lib/make-draft';

import { clearAuthDraftHandoff, markAuthDraftHandoff } from '../lib/shared-device';
import { finishMakeRequest, readPendingMake, reserveMakeRequest } from '../lib/make-request';
import {
  AURA_KEYS, AURA_PALETTES, extractDominantColors, resolveScentAura,
  type AuraKey, type PhotoAuraColors,
} from '../lib/scent-aura';

const MAX_CHARS = 500;



/** 灵感标签胶囊：点击直接填入对应画面描述，复用原有 text 状态与字数统计。 */
const INSPIRATION_TAGS: Array<{ label: string; text: string; aura: AuraKey }> = [
  {
    label: '雨中小屋', aura: 'forest',
    text: '雨点落在山间小屋的铁皮屋顶上。推开窗，松针和湿泥土的凉意涌进来，手心里还有一杯热红茶。想把这个不用赶路的下午留住。',
  },
  {
    label: '雨后的旧书店',
    aura: 'forest',
    text: '梅雨季的傍晚推开巷口旧书店的木门，潮湿的石板路气息混着泛黄纸页与淡淡油墨香，窗外雨声细密，心里格外安静。',
  },
  {
    label: '毕业那晚的海风',
    aura: 'mist',
    text: '六月毕业聚餐散场后，和朋友沿着海岸线走到深夜。咸润微凉的海风拂过衬衫，远处有橘色路灯和淡淡柑橘汽水的清甜，既不舍又轻盈。',
  },
  {
    label: '外婆家的桂花',
    aura: 'sunset',
    text: '秋分前后回到外婆的小院，刚推开木门就闻到满树金桂的暖甜，廊下晒着刚洗好的棉被，屋里正慢火煮着清茶，温柔又安心。',
  },
  {
    label: '冬夜壁炉与雪松',
    aura: 'amber',
    text: '下雪的冬夜窝在木屋里，壁炉里的松木噼啪作响，带着微醺的烟熏木质暖意，窗外是清冽干净的雪松与冷空气。',
  },
  {label:'杭州的小路',aura:'forest',text:'雨后的杭州，和朋友走过一条安静的小路。树荫下的空气湿湿凉凉的，谁也没有急着说话。想把那一点安静留下来。'},
  {label:'橘子汽水',aura:'sunset',text:'放学后坐在球场边，刚开瓶的橘子汽水冒着细泡。晚风吹来青草味，白衬衫上还留着晒过的棉布香。'},
  {label:'雪后的车站',aura:'mist',text:'天刚亮，站台积了一层薄雪。围巾里藏着洗衣皂的香气，远处飘来一点烤栗子的甜味，我在等一个久别的人。'},
  {label:'凌晨的面包房',aura:'amber',text:'拐过街角，面包房刚拉起卷帘门。黄油、烤榛子和第一杯黑咖啡的苦香，让清冷的街道慢慢醒过来。'},
  {label:'白茶与竹影',aura:'forest',text:'午后坐在竹帘下，杯里的白茶渐渐回甘。微风翻动书页，青竹的清气和旧木桌的气息轻轻交叠。'},
  {label:'落日天台',aura:'sunset',text:'夏末的天台，晒了一天的砖墙还暖着。剥开一颗青橘，远处厨房的炊烟缓缓升起来，晚霞正好落在你肩上。'},
  {label:'栀子花开的巷子',aura:'mist',text:'夜里骑车穿过老街，路边的栀子花刚刚开放，白花的香气被晚风吹淡，混着洗过的石板路和一点凉薄荷。'},
];

function nextInspiration(){
  try {
    const key='sunshine-inspiration';
    const i=(Number(sessionStorage.getItem(key))||0)%INSPIRATION_TAGS.length;
    sessionStorage.setItem(key,String(i+1));
    return i;
  } catch { return 0; }
}

/** 精选气味灵感橱窗标本卡（横向滑动，点击一键填入当前模式并联动 Hero 氛围） */
const SHOWCASE_SPECIMENS: Array<{
  id: string;
  code: string;
  title: string;
  notes: [string, string];
  excerpt: string;
  aura: AuraKey;
  theme: 'forest' | 'mist' | 'amber';
  passiveText: string;
  activeDesc: string;
  activeBg: string;
}> = [
  {
    id: 'old-bookstore',
    code: 'NO. 01',
    title: '雨后旧书店',
    notes: ['雪松', '旧纸'],
    excerpt: '潮湿石板路与泛黄纸页的安静时刻',
    aura: 'forest',
    theme: 'forest',
    passiveText: '梅雨季的傍晚推开巷口旧书店的木门，潮湿的石板路气息混着泛黄纸页、淡淡油墨与雪松木架香，窗外雨声细密，心里格外安静。',
    activeDesc: '干净微潮的雪松木质，带着旧书纸页与一点雨后青苔的沉静感，不要甜。',
    activeBg: '雨天',
  },
  {
    id: 'sea-breeze',
    code: 'NO. 02',
    title: '毕业那晚的海风',
    notes: ['柑橘', '白茶'],
    excerpt: '咸润晚风与橘色路灯下的轻盈不舍',
    aura: 'mist',
    theme: 'mist',
    passiveText: '六月毕业聚餐散场后，和朋友沿着海岸线走到深夜。咸润微凉的海风拂过白衬衫，远处有橘色路灯与淡淡柑橘白茶的清甜，既不舍又轻盈。',
    activeDesc: '清冽微凉的海风感，前调有一点明亮柑橘，中后调落回干净舒展的白茶与微咸水汽。',
    activeBg: '户外',
  },
  {
    id: 'winter-fireplace',
    code: 'NO. 03',
    title: '冬夜壁炉',
    notes: ['烟熏木', '琥珀'],
    excerpt: '松木噼啪作响的微醺木质暖意',
    aura: 'amber',
    theme: 'amber',
    passiveText: '下雪的冬夜窝在木屋里，壁炉里的松木噼啪作响，带着微醺的烟熏木质与琥珀暖意，窗外是清冽干净的冷空气。',
    activeDesc: '温暖有包裹感的烟熏木质与琥珀香调，像冬夜壁炉旁的微醺火光，稳重克制。',
    activeBg: '冬天',
  },
];

/**
 * 两个模式的差别只在输入方式，出口是同一条链路。
 * 默认被动式（客户指定）。
 */
const MODES: ModeDef[] = [
  {
    id: 'passive',
    label: '被动式',
    hint: '',
    icon: Compass,
  },
  {
    id: 'active',
    label: '主动式',
    hint: '已经有一些感觉或气味线索？也可以把它们告诉 SUNSHINE。',
    icon: PenLine,
  },
];

/** 底部四个入口的正文由服务端给 —— 价格等按实际配置走。 */
interface InfoBlock { title: string; paragraphs: string[]; qr?: string }
type InfoKey = 'price' | 'data' | 'help';
type InfoMap = Record<InfoKey, InfoBlock>;

interface PreviewResult {
  feeling24D: Feeling24D | null;
  feelingOrigins: Record<string, string> | null;
  dimensionEvidence: Evidence[];
  inputSources: Array<{ sourceId: string; kind: string; name?: string }>;
}

export function MakePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading } = useAuth();
  const surveyStatus = useSurveyStatus(user?.id);
  const fileRef = useRef<HTMLInputElement>(null);
  /** 文件入口单独一个 input —— 见下面附件区的注释。 */
  const docRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [authSaving, setAuthSaving] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftHint, setDraftHint] = useState('');
  const [orderUncertain, setOrderUncertain] = useState(false);
  const [pendingReady, setPendingReady] = useState(false);
  const submittingRef = useRef(false);
  const draftRef = useRef<MakeDraft | null>(null);
  const draftReadyRef = useRef(false);
  const submittedRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [config, setConfig] = useState<{ formulaPrice: string; teamCreation?: boolean } | null>(null);
  const [info, setInfo] = useState<InfoMap | null>(null);
  const helpDialog = useRef<HTMLDialogElement>(null);
  const [infoOpen, setInfoOpen] = useState<InfoKey | null>(null);
  /** 氛围感应：按模式严格隔离，避免被动式与主动式切换时串色残留 */
  const [photoColors, setPhotoColors] = useState<PhotoAuraColors | null>(null);
  const [inspiration,setInspiration]=useState(0);
  const initialInspiration=useRef(false);
  useEffect(()=>{
    if(initialInspiration.current)return;
    initialInspiration.current=true;
    setInspiration(nextInspiration());
  },[]);
  useEffect(()=>{
    if(text || window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const timer=window.setInterval(()=>{
      if(!document.hidden && document.activeElement!==textRef.current)setInspiration(nextInspiration());
    },8000);
    return ()=>window.clearInterval(timer);
  },[text]);
  const [lastPickedTag, setLastPickedTag] = useState<string>('');
  const [lockedAuraByMode, setLockedAuraByMode] = useState<Record<ScentMode, AuraKey | null>>({
    passive: null,
    active: null,
  });
  /** 主动式最新点选的场合/环境标签：点新标签立即切换 Hero，取消/叉掉/改字时清空并按剩余内容重算 */
  const [activePriorityTag, setActivePriorityTag] = useState<string | null>(null);
  /** 水滴波纹微动效计数器：每次氛围色板切换递增，触发一次柔和扩散波纹 */
  const [rippleTick, setRippleTick] = useState(0);
  const prevAuraSigRef = useRef<string>('default');

  /** 线索值。空数组 = 没选。 */
  const [clues, setClues] = useState<ClueValues>({});
  /** 正在编辑哪条线索。 */
  const [sheet, setSheet] = useState<ClueDef | null>(null);
  const [clueBusy, setClueBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  /** V12: 默认只展示主创作区，当下线索展开后仍沿用原来的 CluePicker。 */
  const [nowOpen, setNowOpen] = useState(false);

  /** 调香模式：默认被动式。 */
  const [mode, setMode] = useState<ScentMode>('passive');
  const [active, setActive] = useState<ActiveFields>(EMPTY_ACTIVE);
  /** 切换时的过渡方向，用于播放滑入动画。 */
  const [slide, setSlide] = useState<'left' | 'right'>('right');
  /** 演示模式：不登录、不付款、不调用模型，在本机生成作品 */
  const demo = isDemo();
  /** 全屏过场：调香时出现 */
  const [gen, setGen] = useState<null | { words: string[]; hold: boolean; mood: GenMood }>(null);
  const [completed, setCompleted] = useState(false);
  const resultTransition = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resultTransition.current), []);
  const demoWorkRef = useRef<Work | null>(null);
  /** 企业气味 IP 定制说明 */
  const [brandSheetOpen, setBrandSheetOpen] = useState(false);
  /** 预览后的逐维修正 */
  const [overrides, setOverrides] = useState<Record<string, Band>>({});
  /** 气味留影：每张照片的一句话 */
  const [photoNotes, setPhotoNotes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [fixing, setFixing] = useState<Dimension | null>(null);
  const [wishModal, setWishModal] = useState<{ promptText: string; nearestPreset: PresetScentPublic } | null>(null);

  // 进入创作页时允许保存；结束设备会话或明确退出账号后会立即禁止旧组件回写。
  useEffect(() => { resumeDraftWrites(); }, []);

  useEffect(() => {
    let alive = true;
    setPendingReady(false);
    if (demo || !user) { setOrderUncertain(false); setPendingReady(true); return; }
    void readPendingMake(user.id).then((pending) => {
      if (alive) setOrderUncertain(Boolean(pending));
    }).catch(() => {
      if (alive) { setOrderUncertain(true); setError('无法核验本地订单状态，请检查浏览器存储权限后刷新。'); }
    }).finally(() => { if (alive) setPendingReady(true); });
    return () => { alive = false; };
  }, [demo, user?.id]);

  // 当前状态与本地草稿持续同步，跳转登录前也会显式等待持久化完成.
  // 附件保存的是现有 addFiles 处理后的 base64/正文，不会额外上传原始文件。
  draftRef.current = {
    version: 1, updatedAt: Date.now(), ownerId: user?.id ?? null,
    mode, text, attachments, clues, active, moreOpen, nowOpen,
    feelingOverrides: overrides, photoNotes,
  };

  // 必须先读完草稿再放开表单；否则组件初始空值会覆盖旧草稿。
  useEffect(() => {
    if (loading || draftReady) return;
    let alive = true;
    void (async () => {
      const recovered = await loadMakeDraft(user?.id ?? null);
      if (!alive) return;
      const d = recovered.draft;
      if (d) {
        setMode(d.mode);
        setText(d.text);
        setAttachments(d.attachments);
        setClues(d.clues);
        setActive(d.active);
        setMoreOpen(Boolean(d.moreOpen));
        setNowOpen(Boolean(d.nowOpen));
        setOverrides(cleanFeeling(d.feelingOverrides) as Record<string, Band>);
        setPhotoNotes(d.photoNotes ?? {});
        setDraftHint(recovered.partial
          ? '已恢复文字和线索，但浏览器未能保存附件；请重新添加照片或文件。'
          : '已恢复你之前的创作内容。');
      }
      draftReadyRef.current = true;
      setDraftReady(true);
    })();
    return () => { alive = false; };
  }, [loading, draftReady, user?.id]);

  const persistDraft = async (snapshot: MakeDraft | null): Promise<DraftSaveStatus> => {
    if (!snapshot) return 'failed';
    const status = await saveMakeDraft(snapshot);
    if (status === 'failed') setDraftHint('当前浏览器无法保存草稿。请不要关闭页面或离开创作。');
    else if (status === 'partial' && snapshot.attachments.length)
      setDraftHint('本地存储空间不足：文字可暂存，但照片和文件无法恢复，请勿离开页面。');
    return status;
  };

  // 接收来自市集页「借此灵感去调香」或香材风味志带入的灵感（等待草稿初始化完成后写入，避免被旧草稿覆盖）
  useEffect(() => {
    if (!draftReady) return;
    const state = location.state as {
      marketInspiration?: { text?: string; aura?: AuraKey; title?: string };
    } | null;
    const incoming = state?.marketInspiration;
    if (!incoming?.text) return;

    setMode('passive');
    setText(incoming.text.slice(0, MAX_CHARS));
    if (incoming.aura) {
      setLockedAuraByMode((prev) => ({ ...prev, passive: incoming.aura! }));
    }
    setLastPickedTag(incoming.title ?? '');
    setNotice(incoming.title ? `已带入「${incoming.title}」灵感，可自由改写或直接开始调香。` : '已带入市集灵感，可自由改写。');
    // 清空路由 state，防止刷新页面重复覆盖用户后续编辑
    navigate(location.pathname, { replace: true, state: null });
  }, [draftReady, location.pathname, location.state, navigate]);

  // 文字、两种模式、线索、附件和展开状态一起保存；不覆盖读取中的草稿。
  useEffect(() => {
    if (!draftReady) return;
    const timer = window.setTimeout(() => { void persistDraft(draftRef.current); }, 250);
    return () => window.clearTimeout(timer);
  }, [draftReady, mode, text, attachments, clues, active, moreOpen, nowOpen, overrides, photoNotes, user?.id]);

  // 查看示例、切换主导航时也要写入，不能依赖定时保存恰好触发。
  useEffect(() => () => {
    if (draftReadyRef.current && !submittedRef.current) {
      void saveMakeDraft(draftRef.current!);
    }
  }, []);

  useEffect(() => {
    fetch('/api/app/config', { cache: 'no-store' })
      .then((r) => r.json()).then(setConfig).catch(() => setConfig(null));
    fetch('/api/app/info', { cache: 'no-store' })
      .then((r) => r.json()).then(setInfo).catch(() => setInfo(null));
  }, [user?.id]);

  // 第三层氛围感应：被动式上传照片时，用浏览器原生 Canvas 抽取最新一张图片的主色系
  const latestImageBase64 = [...attachments].reverse().find((a) => a.base64)?.base64 ?? '';
  useEffect(() => {
    if (!latestImageBase64) {
      setPhotoColors(null);
      return;
    }
    let alive = true;
    void extractDominantColors(latestImageBase64).then((colors) => {
      if (alive) setPhotoColors(colors);
    });
    return () => { alive = false; };
  }, [latestImageBase64]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(''); setNotice('');
    setFileBusy(true);
    try {
      const res = await addFiles(attachments, Array.from(files));
      if (res.added?.length) setAttachments((a) => [...a, ...res.added!]);
      if (res.warnings?.length) setNotice(res.warnings.map((w) => `${w.name}：${w.reason}`).join('\n'));
      if (res.rejected?.length) {
        setError(res.rejected.map((r) => `${r.name}：${r.reason}`).join('\n'));
      }
    } finally {
      setFileBusy(false);
      // 同一文件第二次选择也必须触发 change。
      if (fileRef.current) fileRef.current.value = '';
      if (docRef.current) docRef.current.value = '';
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((a) => a.filter((x) => x.id !== id));
  };

  /**
   * 组装要发给服务端的内容。
   *
   * 两个模式在这里汇合 —— 之后走的是同一条链路。
   * 线索在最后一步才拼到正文后面，所以输入框里始终只有用户自己写的东西。
   *
   * 附件摘要**不在这里拼**：服务端会拿 attachments 自己拼（名字 + 抽出来的正文）。
   * 两边都拼过一次的后果已经踩到了 —— 提交文本里「附件：…」和每个文件的
   * 正文整整出现两遍，白白占 prompt 预算，还会让模型以为用户强调了两遍。
   */
  const buildPayload = (withOverrides = true) => {
    const feeling = {
      ...(withOverrides && Object.keys(overrides).length ? { feelingOverrides: overrides } : {}),
    };
    if (mode === 'active') {
      return { text: composeActiveText(active), attachments: [], ...feeling };
    }
    const images = attachments.filter((a) => a.base64);
    // 气味留影：每张照片的一句话按顺序拼在正文后，与照片编号对应。
    const notes = images.map((a, i) => (photoNotes[a.id]?.trim() ? `第 ${i + 1} 张照片：${photoNotes[a.id].trim()}` : ''))
      .filter(Boolean).join('\n');
    const body = [text.trim(), notes].filter(Boolean).join('\n');
    return {
      text: mergeClues(body, clues),
      ...(images[0] ? { image_base64: images[0].base64 } : {}),
      attachments: toPayload(attachments),
      ...feeling,
    };
  };

  /**
   * 能不能提交。
   *
   * 客户要求：不填写任何可选线索也能完成创作。
   * 所以线索永远不是必填，正文和信息至少有一个就行。
   */
  const canSubmit = mode === 'active'
    ? activeFilled(active)
    : Boolean(text.trim() || attachments.length || clueCount(clues) > 0);

  /**
   * 一步完成：调香 + 下单。
   *
   * 不再有「先看画像再下单」的第二步 —— 客户反馈过「为什么要按两次」。
   */
  /** 未登录时先把草稿（含照片、修正）落盘，再去登录；登录后回到这里。 */
  const goLoginSafely = async () => {
    setAuthSaving(true); setError('');
    try {
      const status = await persistDraft(draftRef.current);
      if (status === 'failed' || (status === 'partial' && attachments.length > 0)) {
        setError('草稿尚未完整保存，无法安全跳转登录。请检查浏览器存储空间后重试，避免丢失照片或文件。');
        return;
      }
      markAuthDraftHandoff();
      navigate('/app/login?returnTo=%2Fapp%2Fmake');
    } finally { setAuthSaving(false); }
  };

  /**
   * 免费预览：只跑感觉解译，不生成配方、不建订单。
   * 是可选的一步 —— 主按钮仍然一步完成（客户反馈过「为什么要按两次」）。
   */
  /** 演示模式的输入：与正式提交同样的内容，只是交给本机的演示引擎。 */
  const demoInput = (withOverrides: boolean): DemoInput => {
    const images = attachments.filter((a) => a.base64);
    const docs = attachments.map((a) => a.textContent ?? '').filter(Boolean).join('\n');
    const body = mode === 'active' ? composeActiveText(active) : mergeClues(text.trim(), clues);
    return {
      text: [body, docs].filter(Boolean).join('\n'),
      photos: mode === 'active' ? [] : images.map((a) => ({ base64: a.base64!, note: photoNotes[a.id], name: a.name })),
      overrides: withOverrides ? overrides : undefined,
    };
  };

  /** 过场里飘向中心的词：从你写的内容里读到的。 */
  const genSource = () => [mode === 'active' ? composeActiveText(active) : text, ...(mode === 'active' ? [] : Object.values(photoNotes))].join('，');
  /** 过场这一次的颜色：按你写下的内容（没有可读的词时跟随顶部氛围色 / 照片主色） */
  const genMood = () => resolveGenMood(genSource(), { key: aura.palette.key, fromPhoto: aura.fromPhoto, glowRgb: aura.glowRgb });
  const genWords = () => {
    const src = genSource();
    const words = pickWords(src, 6);
    if (words.length < 3 && attachments.some((a) => a.base64)) words.push('照片里的光');
    return words;
  };

  const doDemoMake = () => {
    if (gen || !canSubmit) return;
    setError('');
    demoWorkRef.current = null;
    setGen({ words: genWords(), hold: false, mood: genMood() });
    void demoCompose(demoInput(true)).then((w) => { rememberDemoWork(w); demoWorkRef.current = w; })
      .catch(() => { setGen(null); setError('演示生成失败，请换一段内容再试。'); });
  };

  const finishDemo = () => {
    const go = () => {
      const w = demoWorkRef.current;
      if (w) {
        const check = matchPresetByFeeling(
          (w.feeling24D ?? {}) as Record<string, string>,
          w.sourceText ?? text,
        );
        if (check.matchStatus === 'UNMATCHED_DEVELOPING') {
          setGen(null);
          setBusy(false);
          setWishModal({
            promptText: (w.sourceText ?? text).trim(),
            nearestPreset: check.nearestPreset,
          });
          return;
        }
        navigate(`/app/asset/${w.id}`, { state: { freshReveal: true } });
        return;
      }
      window.setTimeout(go, 120);
    };
    go();
  };

  const doPreview = async () => {
    if (previewBusy || busy || fileBusy || !canSubmit) return;
    if (demo) {
      setPreviewBusy(true); setError('');
      try {
        const p = await demoPreview(demoInput(false));
        setPreview(p);
        setPreviewOpen(true);
      } finally { setPreviewBusy(false); }
      return;
    }
    if (!user) { await goLoginSafely(); return; }
    setPreviewBusy(true); setError('');
    try {
      const r = await fetch('/api/app/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(false)),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || '这次没能读出感觉画像，请稍后再试');
      setPreview({
        feeling24D: d.feeling24D ?? null,
        feelingOrigins: d.feelingOrigins ?? null,
        dimensionEvidence: Array.isArray(d.dimensionEvidence) ? d.dimensionEvidence : [],
        inputSources: Array.isArray(d.inputSources) ? d.inputSources : [],
      });
      setPreviewOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '预览失败');
    } finally { setPreviewBusy(false); }
  };

  const doMake = async () => {
    if (demo) { doDemoMake(); return; }
    if (fileBusy || authSaving || !draftReady || !pendingReady || busy || submittingRef.current || orderUncertain) return;
    if (!user) {
      // 登录前确保照片（压缩后的 base64）、文件正文、文字与全部线索已实际写入本地。
      await goLoginSafely();
      return;
    }
    submittingRef.current = true;
    setCompleted(false);
    setBusy(true); setError('');
    setGen({ words: genWords(), hold: true, mood: genMood() });
    try {
      const reservation = await reserveMakeRequest(user.id);
      if (!reservation.created) {
        setOrderUncertain(true);
        setError('此账号已有待确认的订单请求，请先查询订单或联系客服核实。');
        return;
      }
      const requestId = reservation.pending.requestId;
      const r = await fetch('/api/app/make', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': requestId },
        body: JSON.stringify(buildPayload()),
      });
      let d = await r.json();
      /*
        异步创作模式：服务端先受理（202 + creationId），订单要等配方做完才返回。
        每 2 秒查一次任务状态，最多等 10 分钟：
          READY      → 拿 response 当作原本的下单结果继续走
          FAILED/INTERRUPTED → 任务失败，按错误码给一句人话，清掉本地挂起标记
          超时仍在跑 → 提示去「我的」看，别重复提交
      */
      if (r.status === 202 && typeof d.creationId === 'string' && d.creationId) {
        const deadline = Date.now() + 10 * 60 * 1000;
        let got = false;
        while (Date.now() < deadline) {
          await new Promise((res) => window.setTimeout(res, 2000));
          const res2 = await fetch(`/api/app/creations/${encodeURIComponent(d.creationId)}`, { cache: 'no-store' });
          if (!res2.ok) throw new Error('创作任务状态暂时无法读取，请稍后到「我的」查看订单');
          const c = (await res2.json()).creation;
          if (c?.status === 'READY' && c.response) { d = c.response; got = true; break; }
          if (c?.status === 'FAILED' || c?.status === 'INTERRUPTED') {
            await finishMakeRequest(user.id, requestId);
            throw new Error(
              String(c?.errorCode || '') === 'INSUFFICIENT_MATERIAL_COVERAGE'
                ? '这段内容还不足以支撑一支完整配方：再多写一点具体的场景、感受或细节，然后重试。'
                : '本次创作未能完成，请检查内容后重试',
            );
          }
        }
        if (!got) throw new Error('创作仍在处理中，请到「我的」查看订单状态；确认前请勿重复提交');
      }
      // 服务端会把「读不出信息」这类可修复的失败连同一句怎么改一起给回来，
      // 原样显示；其余情况才用兜底文案
      if (!r.ok || !d.order || typeof d.order.id !== 'string' || !d.order.id) {
        // 未匹配任何预制香：转入「新香研发中」许愿问卷，不算创作失败。
        if (r.status === 422 && d.code === 'PRESET_UNMATCHED_DEVELOPING') {
          await finishMakeRequest(user.id, requestId);
          const nearestRaw = d.nearestPreset as { preset_id?: string } | null | undefined;
          const matched = nearestRaw?.preset_id
            ? PRESET_SCENTS_PUBLIC.find((p) => p.preset_id === nearestRaw.preset_id)
            : undefined;
          setWishModal({
            promptText: text.trim(),
            nearestPreset: matched ?? PRESET_SCENTS_PUBLIC[0],
          });
          return;
        }
        // 仅兼容后端明确发生在建单前的拒绝；408/409 等不能据此认定没建单。
        if ([400, 401, 403, 413, 415, 422, 429].includes(r.status)) {
          await finishMakeRequest(user.id, requestId);
          throw new Error(d.error || '这次没有下单成功，请调整内容后重试');
        }
        throw new Error(d.error || '订单创建结果无法确认，请先查询我的订单');
      }
      // 仅在服务端确认创建订单后清草稿，失败时用户可以回来继续修改/重试。
      submittedRef.current = true;
      blockDraftWrites();
      const cleared = await clearMakeDraft();
      if (!cleared) window.alert('订单已创建，但浏览器未确认清除本地草稿。请手动清除本网站的站点存储数据。');
      try { await finishMakeRequest(user.id, requestId); }
      catch { window.alert('订单已创建，但本地请求记录未能清理；请保留订单信息并联系客服。'); }
      clearAuthDraftHandoff();
      const { assetId, id } = d.order;
      const openResult = () => {
        if (assetId) {
          try { sessionStorage.setItem(`sunshine_fresh_reveal_${assetId}`, '1'); } catch { /* ignore */ }
          navigate(`/app/asset/${assetId}`, { state: { freshReveal: true } });
        } else {
          navigate(`/app/order/${id}`);
        }
      };
      if (document.querySelector('.gen') && !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setCompleted(true);
        resultTransition.current = window.setTimeout(openResult, 480);
      } else {
        openResult();
      }
    } catch (e) {
      let stillPending = true;
      try { stillPending = Boolean(await readPendingMake(user.id)); } catch { /* keep blocked */ }
      if (stillPending) {
        setOrderUncertain(true);
        setError('服务端可能已经创建订单，但前端没有收到成功确认。请到「我的」查看订单或联系客服核实；确认前暂停再次提交。');
      } else setError(e instanceof Error ? e.message : '下单失败');
    } finally {
      if (resultTransition.current === undefined) {
        submittingRef.current = false;
        setBusy(false);
        setGen(null);
      }
    }
  };

  /**
   * 取一次位置；设备定位失败后，单独征得同意才使用 IP 城市估算。
   *
   * 抽出来是因为现在有两个调用方 —— 面板里的单条线索，
   * 以及「一键带入当下」要一次性拿齐。两边必须走同一套逻辑，
   * 否则同一台手机上两个入口会给出不一样的结果。
   */
  const fetchLocated = async () => {
    const geo = await getLocation();
    if (geo.ok && geo.lat !== undefined && geo.lng !== undefined) {
      return { located: await locateByCoords(geo.lat, geo.lng), geoError: '', source: '设备定位' };
    }
    const reason = geo.error ?? '定位没成功';
    if (!window.confirm(`${reason}。是否允许通过服务端按网络 IP 估算城市和天气？结果可能有偏差；取消后可手动填写。`)) {
      return { located: { ok: false, place: null, weather: null, notes: [] }, geoError: `${reason}；未启用 IP 估算`, source: '' };
    }
    return { located: await locateByIp(), geoError: reason, source: 'IP估算' };
  };

  /**
   * 一键带入当下。
   *
   * 客户要求：时间、地点、天气、季节这几个「系统本来就知道」的线索，
   * 不用一条条点开面板，一个按钮全部填好。
   *
   * 只填取到的：定位失败就不写地点，天气没取到就不写天气 ——
   * 编一个假的进去比留空更糟，用户不会去核对。
   */
  const fillAllNow = async () => {
    setClueBusy(true);
    setNotice('');
    setError('');
    try {
      // 时间和季节不需要网络，先落定
      const next: ClueValues = {
        ...clues,
        time: [localDateTime()],
        season: [seasonNow()],
      };
      const missed: string[] = [];

      const { located, geoError, source } = await fetchLocated();
      if (located.place) next.place = [`${source === 'IP估算' ? located.place.city || located.place.province || placeWord(located.place) : placeWord(located.place)}（${source}）`];
      else missed.push('地点');
      if (located.weather) next.weather = [`${weatherDetail(located.weather)}（${source}）`];
      else missed.push('天气');

      setClues(next);

      const notes = geoError ? [geoError] : [];
      if (located.place || located.weather) notes.push(`位置和天气来源：${source}${source === 'IP估算' ? '，仅为城市级估计，可手动修改' : ''}`);
      if (missed.length) notes.push(`${missed.join('、')}没取到，点开自己选`);
      setNotice(notes.length
        ? notes.join('；')
        : '已带入当下：时间、地点、天气、季节。不对可以点开改。');
    } finally {
      setClueBusy(false);
    }
  };

  /** 面板里的「一键用当下 / 用当前位置 / 用当前天气 / 一键用当前季节」。 */
  const quickValue = async (def: ClueDef) => {
    if (def.id === 'time') {
      return { ok: true, values: [localDateTime()], message: '已用你设备当前的时间，可以继续修改。' };
    }
    if (def.id === 'season') {
      return { ok: true, values: [seasonNow()], message: '已按设备日期与月份带入，可以继续修改。' };
    }

    setClueBusy(true);
    try {
      const { located, geoError, source } = await fetchLocated();
      const notes = [...(located.notes ?? [])];
      if (geoError) notes.unshift(geoError);
      if (source) notes.push(`来源：${source}${source === 'IP估算' ? '，仅为城市级估计' : ''}`);

      if (def.id === 'place') {
        if (!located.place) {
          return { ok: false, message: notes.join('；') || '没取到，直接手选或写地名吧。' };
        }
        return {
          ok: true,
          values: [`${source === 'IP估算' ? located.place.city || located.place.province || placeWord(located.place) : placeWord(located.place)}（${source}）`],
          // 值本身已经作为胶囊显示在面板上了，这里只说拿不到的部分，
          // 不重复念一遍地名（以前两句一模一样）
          message: notes.join('；') || '取到了，不对可以直接改。',
        };
      }
      if (def.id === 'weather') {
        if (!located.weather) {
          return { ok: false, message: notes.join('；') || '天气没取到，手选一个吧。' };
        }
        return {
          ok: true,
          values: [`${weatherDetail(located.weather)}（${source}）`],
          message: notes.join('；') || '取到了，不对可以直接改。',
        };
      }
      return { ok: false, message: '这条线索没有一键取值。' };
    } finally {
      setClueBusy(false);
    }
  };

  // 汇总当前激活模式的气味线索与标签（严格隔离被动式 / 主动式，互不残留）
  const activeTags = [
    ...active.occasion.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
    ...active.background.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
  ];
  const passiveClueTags = Object.values(clues).flat().filter(Boolean);
  const currentTags = mode === 'active' ? activeTags : passiveClueTags;
  const currentText = mode === 'active' ? active.description : text;
  const clueTotal = mode === 'active'
    ? (active.description.trim() ? 1 : 0) + activeTags.length
    : (text.trim() ? 1 : 0) + attachments.length + clueCount(clues);

  // 确认 activePriorityTag 仍在已选标签中，若已被删掉则自动失效
  const validPriorityTag = mode === 'active' && activePriorityTag && activeTags.includes(activePriorityTag)
    ? activePriorityTag
    : null;

  const aura = resolveScentAura({
    tags: currentTags,
    text: currentText,
    clueTotal,
    priorityTag: validPriorityTag,
    lockedAura: clueTotal > 0 ? lockedAuraByMode[mode] : null,
    photoColors: mode === 'passive' ? photoColors : null,
  });

  const auraSignature = aura.fromPhoto ? `photo:${aura.glowRgb}` : aura.palette.key;
  useEffect(() => {
    if (prevAuraSigRef.current !== auraSignature) {
      prevAuraSigRef.current = auraSignature;
      setRippleTick((n) => n + 1);
    }
  }, [auraSignature]);

  if (loading || !draftReady) {
    return <AppShell title="阳光调香师"><div className="app-loading"><p>正在恢复创作内容…</p></div></AppShell>;
  }

  const moreSelected = MORE_CLUES.filter((c) => (clues[c.id]?.length ?? 0) > 0).length;
  const nowSelected = COMMON_CLUES.filter((c) => (clues[c.id]?.length ?? 0) > 0).length;
  const priceReady = Boolean(config?.formulaPrice && /^\d+(?:\.\d{1,2})?$/.test(String(config.formulaPrice)));
  /** 图片与文件各自还剩多少名额。 */
  const left = remaining(attachments);
  const images = attachments.filter((a) => a.base64);
  const docs = attachments.filter((a) => !a.base64);

  const renderChip = (c: ClueDef) => {
    const Icon = c.icon;
    const value = clueDisplay(c.id, clues);
    return (
      <button
        key={c.id}
        type="button"
        className={`clue-chip ${value ? 'is-on' : ''}`}
        onClick={() => { setSheet(c); setError(''); }}
        aria-pressed={Boolean(value)}
        aria-haspopup="dialog"
        aria-label={value ? `${c.label}，已选 ${value}，点击修改` : `${c.label}，点击选择`}
      >
        <Icon size={15} />
        <span className="clue-chip__label">
          {c.label}
          {value && <small className="clue-chip__value">{value}</small>}
        </span>
      </button>
    );
  };

  const orbitDotPositions: Array<{ cx: number; cy: number; r: number }> = [
    { cx: 114, cy: 40, r: 2.2 },
    { cx: 202, cy: 96, r: 1.8 },
    { cx: 122, cy: 96, r: 1.7 },
    { cx: 212, cy: 46, r: 2.0 },
    { cx: 164, cy: 14, r: 1.9 },
  ];

  const applyShowcaseSpecimen = (specimen: (typeof SHOWCASE_SPECIMENS)[number]) => {
    setNotice('');
    setLockedAuraByMode((prev) => ({ ...prev, [mode]: specimen.aura }));
    if (mode === 'active') {
      setActivePriorityTag(null);
      setActive((prev) => ({
        ...prev,
        description: specimen.activeDesc.slice(0, MAX_CHARS),
        background: specimen.activeBg,
      }));
    } else {
      setLastPickedTag(specimen.title);
      setText(specimen.passiveText.slice(0, MAX_CHARS));
      textRef.current?.focus();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const ctaBusy = busy || authSaving || fileBusy;
  const ctaDisabled = demo
    ? !canSubmit || Boolean(gen)
    : !canSubmit || !priceReady || !draftReady || !pendingReady || orderUncertain || busy;
  const ctaLabel = busy
    ? '正在调香…'
    : authSaving
      ? '正在保存草稿…'
      : fileBusy
        ? '正在处理附件…'
        : priceReady || demo
          ? '开始调香'
          : '正在准备调香…';

  /** Phase 6：将「开始调香」大按钮收进主调香台卡片最底部，消除底部双重悬浮遮挡 */
  const overrideCount = Object.keys(overrides).length;
  const makeActionBlock = (
    <div className="make-inline-cta">
      {overrideCount > 0 && (
        <div className="ss-carry" role="status">
          <Eye size={15} aria-hidden="true" />
          <span>你修正了 <strong>{overrideCount}</strong> 个方向：{Object.entries(overrides).map(([d, b]) => `${DIM_CN[d as Dimension]}${b === 'HIGH' ? '↑' : b === 'LOW' ? '↓' : '·'}`).join(' ')}</span>
          <button type="button" onClick={() => setOverrides({})}>清除</button>
        </div>
      )}
      <p className="make-inline-cta__hint">{demo ? '演示模式 · 本机生成，不登录、不付款' : config?.teamCreation ? '团队免付 · 仅限本人创作数字作品' : priceReady ? `本次调香 ¥${config?.formulaPrice} · 含 24 维感觉画像` : '正在确认调香价格'}</p>
      <button
        type="button"
        className="app-btn app-btn--primary app-btn--block"
        disabled={ctaDisabled || ctaBusy}
        onClick={doMake}
      >
        {ctaBusy && <span className="app-spinner" />}
        {ctaLabel}
      </button>
      <button
        type="button"
        className="ss-preview-btn"
        disabled={!canSubmit || previewBusy || ctaBusy || orderUncertain}
        onClick={() => void doPreview()}
      >
        {previewBusy ? <Loader2 size={14} className="spin" /> : <Eye size={14} />}
        {previewBusy ? '正在读你的内容…' : '先免费看看读到了什么（可选，不扣费）'}
      </button>
    </div>
  );

  const totalExtraClues = nowSelected + moreSelected;

  return (
    <AppShell
      title="阳光调香师"
      mesh={aura.mesh}
      onSurvey={loading || surveyStatus === 'completed' || surveyStatus === 'loading' ? undefined : () => { void persistDraft(draftRef.current).then(() => navigate('/app/survey')); }}
    >
      {gen && (
        <Generating
          words={gen.words}
          mood={gen.mood}
          hold={gen.hold}
          completed={completed}
          minMs={gen.hold ? 7200 : 5600}
          onDone={finishDemo}
          onHide={gen.hold ? () => setGen(null) : undefined}
          foot={demo ? '演示模式 · 本机生成' : config?.teamCreation ? '完成后自动保存至我的作品' : '请不要关闭页面，完成后需要你确认付款'}
        />
      )}
      <div className="v4-make">
      {/* V3.1：6 套高辨识度氛围色板多层 opacity 平滑过渡 + 大范围光晕 + 水滴扩散波纹 */}
      <section
        className="make-v12-hero make-v2-hero-card"
        style={{ borderColor: aura.palette.borderColor }}
        data-aura={aura.fromPhoto ? 'photo' : aura.palette.key}
      >
        <div className="scent-dust" aria-hidden="true">
          <i /><i /><i /><i /><i /><i />
        </div>
        {/* 多层背景叠加：通过 opacity 700ms 过渡实现如香气晕开般的丝滑整卡变色 */}
        {AURA_KEYS.map((key) => (
          <span
            key={key}
            className="make-v2-hero-card__layer"
            style={{
              background: AURA_PALETTES[key].bgGradient,
              opacity: !aura.fromPhoto && aura.palette.key === key ? 1 : 0,
            }}
            aria-hidden="true"
          />
        ))}
        <span
          className="make-v2-hero-card__layer"
          style={{
            background: aura.photoBgGradient ?? AURA_PALETTES.default.bgGradient,
            opacity: aura.fromPhoto ? 1 : 0,
          }}
          aria-hidden="true"
        />

        {/* 右侧大范围水滴光晕（随氛围与照片主色实时联动） */}
        <span
          className="make-v2-hero-card__glow"
          style={{
            background: `radial-gradient(circle, rgba(${aura.glowRgb}, ${aura.glowAlpha}) 0%, rgba(${aura.glowRgb}, ${(aura.glowAlpha * 0.35).toFixed(3)}) 42%, rgba(${aura.glowRgb}, 0) 74%)`,
          }}
          aria-hidden="true"
        />

        <svg
          className="make-v12-hero__ornament"
          viewBox="0 0 220 150"
          fill="none"
          aria-hidden="true"
        >
          {rippleTick > 0 && (
            <circle
              key={`ripple-${rippleTick}`}
              className="make-v2-hero__ripple"
              cx="164"
              cy="64"
              r="36"
              stroke={aura.stroke}
              strokeWidth="1.2"
            />
          )}
          <circle cx="164" cy="64" r="54" stroke={aura.stroke} strokeWidth="0.95" strokeDasharray="3 5" opacity="0.46" />
          <ellipse cx="164" cy="64" rx="76" ry="26" transform="rotate(-18 164 64)" stroke={aura.palette.accent} strokeWidth="0.85" opacity="0.24" />
          <path
            d="M164 26C164 26 144 56 144 74C144 85.046 152.954 94 164 94C175.046 94 184 85.046 184 74C184 56 164 26 164 26Z"
            stroke={aura.stroke}
            strokeWidth="1.1"
            opacity="0.55"
          />
          <path
            d="M164 40C164 40 152 60 152 72C152 78.627 157.373 84 164 84C170.627 84 176 78.627 176 72C176 60 164 40 164 40Z"
            stroke={aura.palette.accent}
            strokeWidth="0.85"
            opacity="0.34"
          />
          {orbitDotPositions.slice(0, aura.orbitDots).map((dot, idx) => (
            <circle
              key={idx}
              cx={dot.cx}
              cy={dot.cy}
              r={dot.r}
              fill={idx % 2 === 0 ? aura.stroke : aura.palette.accent}
              opacity={idx === 0 ? 0.9 : 0.7}
            />
          ))}
          {/* 璀璨银河专属微弱闪烁星芒光点 */}
          {aura.palette.key === 'galaxy' && !aura.fromPhoto && (
            <g className="make-v2-hero__stars" aria-hidden="true">
              <path
                className="make-v2-hero__star make-v2-hero__star--1"
                d="M124 22L125.6 26.4L130 28L125.6 29.6L124 34L122.4 29.6L118 28L122.4 26.4Z"
                fill="#FFFFFF"
              />
              <path
                className="make-v2-hero__star make-v2-hero__star--2"
                d="M198 26L199.2 29.3L202.5 30.5L199.2 31.7L198 35L196.8 31.7L193.5 30.5L196.8 29.3Z"
                fill="#E4EEFF"
              />
              <path
                className="make-v2-hero__star make-v2-hero__star--3"
                d="M142 108L143.1 111L146 112L143.1 113L142 116L140.9 113L138 112L140.9 111Z"
                fill="#FFFFFF"
              />
              <path
                className="make-v2-hero__star make-v2-hero__star--4"
                d="M206 76L207 78.6L209.6 79.6L207 80.6L206 83.2L205 80.6L202.4 79.6L205 78.6Z"
                fill="#E4EEFF"
              />
            </g>
          )}
        </svg>

        <div className="make-v2-hero-card__top">
          <span className="make-v12-eyebrow" style={{ color: aura.stroke }}>SUNSHINE · DATA TO SCENT</span>
          <span className="make-v2-hero-card__status" aria-live="polite">
            <i
              className="make-v2-hero-card__dot"
              style={{
                background: `rgb(${aura.glowRgb})`,
                color: `rgba(${aura.glowRgb}, 0.85)`,
              }}
              aria-hidden="true"
            />
            {clueTotal > 0
              ? `${aura.displayLabel} · 已投入 ${clueTotal} 条线索`
              : `${aura.displayLabel} · 静候气味线索`}
          </span>
        </div>

        <h1>把生活线索，酿成<em style={{ color: aura.stroke }}>专属气味</em></h1>
        <p>照片、文字与片刻感受，皆可成香。</p>

      </section>

      <div className="v4-make__main">
      {/* 被动式 / 主动式：两种输入方式，出口是同一条链路。用户调查问卷在右上角。 */}
      <div className="v3-switch">
        <ModeSwitch
          modes={MODES}
          value={mode}
          onChange={(m) => {
            if (m === mode) return;
            setSlide(m === 'active' ? 'right' : 'left');
            setMode(m);
            setError('');
          }}
        />
      </div>

      <ModeHint text={MODES.find((m) => m.id === mode)!.hint} />
      {draftHint && (
        <div className="make-draft-hint" role="status">
          <Sparkles size={12} className="make-draft-hint__icon" aria-hidden="true" />
          <span className="make-draft-hint__text">{draftHint}</span>
          <button
            type="button"
            className="make-draft-hint__close"
            onClick={() => setDraftHint('')}
            aria-label="关闭提示"
          >
            <X size={13} />
          </button>
        </div>
      )}
      {orderUncertain && <div className="make-draft-hint" role="alert">
        <div>
          <strong>上次订单创建结果尚不确定。</strong> 为避免重复下单，已暂停继续提交。
          <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
            <button type="button" className="make-link" onClick={() => navigate('/app/me')}>先查看我的订单 →</button>
            <span>请查询订单或联系客服核实；订单状态确认前暂停再次提交。</span>
          </div>
        </div>
      </div>}

      {/* 内容区：切换时整块平移淡入 */}
      <div key={mode} className={`mode-pane mode-pane--${slide}`}>
        {mode === 'passive' ? (
          <>
            <div className="make-v12-composer">
              <section className="make-head">
                <h2>你想把什么变成香？</h2>
              </section>

              <div className="make-input">
                <textarea
                  ref={textRef}
                  value={text}
                  onChange={(e) => {
                    const nextVal = e.target.value.slice(0, MAX_CHARS);
                    setText(nextVal);
                    setLockedAuraByMode((prev) => ({ ...prev, passive: null }));
                    setLastPickedTag('');
                  }}
                  maxLength={MAX_CHARS}
                  aria-label="输入你想变成香的内容"
                  placeholder={'比如「'+INSPIRATION_TAGS[inspiration].label+'」 · '+INSPIRATION_TAGS[inspiration].text}
                />
              </div>
              <div className="make-v12-composer__meta">
                <button type="button" className="make-link make-link--fill" onClick={() => {
                  const example=INSPIRATION_TAGS[inspiration];
                  setText(example.text);
                  setLastPickedTag(example.label);
                  setLockedAuraByMode(prev=>({...prev,passive:example.aura}));
                  setInspiration(nextInspiration());
                  setNotice('已填入一段示例，可以自由改写。');
                }}>试试示例 ↗</button>
                <span className="make-input__count">{text.length} / {MAX_CHARS}</span>
              </div>

              {/* 单行可横向滑动灵感标签胶囊（不折行、不挤占首屏） */}
              <div className="make-inspirations scrollbar-hide" aria-label="灵感标签">
                {INSPIRATION_TAGS.map((tag) => (
                  <button
                    key={tag.label}
                    type="button"
                    className={`make-inspiration-pill ${lastPickedTag === tag.label ? 'is-active' : ''}`}
                    onClick={() => {
                      setLastPickedTag(tag.label);
                      setLockedAuraByMode((prev) => ({ ...prev, passive: tag.aura }));
                      setText(tag.text.slice(0, MAX_CHARS));
                      setNotice('');
                      textRef.current?.focus();
                    }}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
              {text.trim().length > 0 && text.trim().length < 20 && (
                <p className="make-lead make-lead--nudge" role="status">
                  再补两句场景、味道或感受，更容易匹配到完整配方。
                </p>
              )}

              <input
                ref={fileRef}
                type="file"
                multiple
                accept={IMAGE_ACCEPT}
                data-upload="image"
                style={{ display: 'none' }}
                onChange={(e) => void onFiles(e.target.files)}
              />
              <input
                ref={docRef}
                type="file"
                multiple
                data-upload="file"
                style={{ display: 'none' }}
                onChange={(e) => void onFiles(e.target.files)}
              />

              {/* 气味留影：照片并入被动式，每张照片下面可以写一句话 */}
              {images.length > 0 && (
                <div className="v3-photos" aria-label="气味留影">
                  <div className="v3-photos__row scrollbar-hide">
                    {images.map((a, i) => (
                      <div key={a.id} className="v3-photo">
                        <img src={`data:image/jpeg;base64,${a.base64}`} alt={`第 ${i + 1} 张照片`} />
                        <span className="v3-photo__no">{String(i + 1).padStart(2, '0')}</span>
                        <button type="button" className="v3-photo__rm" onClick={() => removeAttachment(a.id)} aria-label={`移除第 ${i + 1} 张照片`}>
                          <X size={13} />
                        </button>
                        <input
                          aria-label={`第 ${i + 1} 张照片的一句话`}
                          value={photoNotes[a.id] ?? ''}
                          maxLength={60}
                          placeholder="这一刻是…"
                          onChange={(e) => setPhotoNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                        />
                      </div>
                    ))}
                    {left.images > 0 && (
                      <button type="button" className="v3-photo v3-photo--add" onClick={() => fileRef.current?.click()} disabled={fileBusy} aria-label="再加一张照片">
                        {fileBusy ? <Loader2 size={18} className="spin" /> : <Camera size={18} />}
                        再加一张
                        <small>{left.usedImages}/{MAX_IMAGES}</small>
                      </button>
                    )}
                  </div>
                  <p className="v3-photos__hint">气味留影：给每张照片配一句话（可选），SUNSHINE 会逐张读画面里的光、色、温度与质地。</p>
                </div>
              )}

              {docs.length > 0 && (
                <ul className="file-list">
                  {docs.map((a) => (
                    <li key={a.id}>
                      <span className="file-list__ext">{a.ext.toUpperCase()}</span>
                      <span className="file-list__body">
                        <strong>{a.name}</strong>
                        <small>{kindLabel(a.kind)} · {humanSize(a.size)}</small>
                        {a.readWarning && <small role="status">{a.readWarning}</small>}
                      </span>
                      <button type="button" onClick={() => removeAttachment(a.id)} aria-label="移除">
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* 一行工具：照片 / 文件 / 带入此刻 / 更多线索 */}
              <div className="v3-tools">
                {images.length === 0 && (
                  <button type="button" className="v3-tool" onClick={() => fileRef.current?.click()} disabled={left.images <= 0 || fileBusy}>
                    {fileBusy ? <Loader2 size={14} className="spin" /> : <Camera size={14} />} 气味留影 <em>传照片</em>
                  </button>
                )}
                <button type="button" className="v3-tool" onClick={() => docRef.current?.click()} disabled={left.others <= 0 || fileBusy} title={`日记、歌词或文档，最多 ${MAX_OTHERS} 个`}>
                  <Paperclip size={14} /> 文件 {left.usedOthers > 0 && <em>{left.usedOthers}/{MAX_OTHERS}</em>}
                </button>
                <button type="button" className="v3-tool" onClick={() => void fillAllNow()} disabled={clueBusy || busy}>
                  {clueBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} 带入此刻
                </button>
                <button
                  type="button"
                  className={`v3-tool ${nowOpen ? 'is-on' : ''}`}
                  aria-expanded={nowOpen}
                  aria-controls="make-inline-clues-panel"
                  onClick={() => setNowOpen((v) => !v)}
                >
                  更多线索 {totalExtraClues > 0 && <em>{totalExtraClues}</em>}
                  <ChevronDown size={13} className={`make-v12-chevron ${nowOpen ? 'is-open' : ''}`} />
                </button>
              </div>

              {nowOpen && (
                <div id="make-inline-clues-panel" className="make-inline-clues__panel">
                  <div className="make-v12-group-label" style={{ marginTop: 4 }}>此刻状态</div>
                  <div className="clue-row">{COMMON_CLUES.map(renderChip)}</div>
                  <div className="make-v12-group-label">场景与季节</div>
                  <div className="clue-row clue-row--deep">{MORE_CLUES.filter((c) => ['occasion', 'season', 'outfit'].includes(c.id)).map(renderChip)}</div>
                  <div className="make-v12-group-label">个人与东方线索</div>
                  <div className="clue-row clue-row--deep">{MORE_CLUES.filter((c) => ['birthday', 'mbti', 'zodiac', 'lucky', 'bazi'].includes(c.id)).map(renderChip)}</div>
                </div>
              )}

              {makeActionBlock}
            </div>

            {/*
              保留原有图片 / 文件双入口与数量检查（当前按钮位于输入卡片内部）。

              原因：手机上如果 accept 里同时写了图片和文档扩展名，
              系统选择器会**默认弹相册**，用户根本翻不到「浏览文件」——
              看起来就是「只能传图片」。拆成两个 input 之后，
              图片口带 accept="image/*"（相机/相册），文件口不带 accept
              （完整文件浏览器，任意格式都能选）。
            */}
            {(left.images <= 0 || left.others <= 0) && (
              <p className="make-full">
                <Paperclip size={13} />
                {left.images <= 0 ? `图片已满 ${MAX_IMAGES} 张` : ''}
                {left.images <= 0 && left.others <= 0 ? '，' : ''}
                {left.others <= 0 ? `文件已满 ${MAX_OTHERS} 个` : ''}
                ，删掉一个才能再加
              </p>
            )}
          </>
        ) : (
          <ActiveForm
            value={active}
            onChange={(next) => {
              setActive(next);
              setLockedAuraByMode((prev) => ({ ...prev, active: null }));
            }}
            onTagAction={(tag) => {
              setLockedAuraByMode((prev) => ({ ...prev, active: null }));
              setActivePriorityTag(tag);
            }}
            disabled={busy}
            footer={makeActionBlock}
          />
        )}

        {!priceReady && !demo && <p className="make-notice" role="status">价格尚未从服务端确认，暂时不能开始调香。可刷新页面重试，不会使用默认金额。</p>}
        {notice && <p className="make-notice">{notice}</p>}
        {error && <p className="app-error" style={{ whiteSpace: 'pre-line' }}>{error}</p>}

      </div>

      {/* 电脑端：创作台下方的三步说明（手机端不显示，避免拉长首屏） */}
      <ol className="v4-steps" aria-label="调香三步">
        {[
          ['01', '投递生活线索', '写一段文字，或上传照片并配上说明'],
          ['02', '解译 24 维感觉画像', '每个感觉都写明依据，不对可以先修正'],
          ['03', '生成专属气味作品', '名字、气味描述与封存的执行级配方'],
        ].map(([n, t, d]) => (
          <li key={n}><i>{n}</i><strong>{t}</strong><small>{d}</small></li>
        ))}
      </ol>
      </div>

      <aside className="v4-make__aside" aria-label="灵感与服务">
        {/* V3：横向滑动「精选气味灵感橱窗」（点击一键填入当前模式并联动 Hero 氛围） */}
        <section className="make-showcase" aria-label="精选气味灵感橱窗">
          <div className="make-showcase__head">
            <h3>近期气味灵感</h3>
            <button type="button" className="make-link" onClick={() => navigate('/app/sample')}>
              作品示例 →
            </button>
          </div>
          <div className="make-showcase__rail scrollbar-hide">
            {SHOWCASE_SPECIMENS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`make-specimen make-specimen--${item.theme}`}
                onClick={() => applyShowcaseSpecimen(item)}
              >
                <span className="make-specimen__code">{item.code}</span>
                <strong>{item.title}</strong>
                <div className="make-specimen__notes">
                  {item.notes.map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                </div>
                <p>{item.excerpt}</p>
              </button>
            ))}
          </div>
        </section>

        {/* 首屏下方：双联卡承接「个人气味 IP」与「企业气味 IP」 */}
        <section className="make-ip-grid" aria-label="气味 IP 服务">
          <button
            type="button"
            className="make-ip-card make-ip-card--personal"
            onClick={() => navigate('/app/me')}
          >
            <div className="make-ip-card__top">
              <span className="make-ip-card__eyebrow">PERSONAL IP</span>
              <ArrowUpRight size={15} className="make-ip-card__arrow" aria-hidden="true" />
            </div>
            <div className="make-ip-card__title">
              <UserRound size={15} aria-hidden="true" />
              <strong>个人气味 IP</strong>
            </div>
            <p>沉淀你的专属气味档案</p>
          </button>

          {/* 企业气味 IP：咨询入口（共同创作入口在「我的 · 气味轨迹」里） */}
          <button
            type="button"
            className="make-ip-card make-ip-card--brand"
            onClick={() => setBrandSheetOpen(true)}
            aria-haspopup="dialog"
          >
            <div className="make-ip-card__top">
              <span className="make-ip-card__eyebrow">BRAND IP</span>
              <ArrowUpRight size={15} className="make-ip-card__arrow" aria-hidden="true" />
            </div>
            <div className="make-ip-card__title">
              <Building2 size={15} aria-hidden="true" />
              <strong>企业气味 IP</strong>
            </div>
            <p>空间与品牌的定制嗅觉名片</p>
          </button>
        </section>

        {/* 底部入口：作品示例 / 价格与交付 / 资料说明 / 帮助 */}
        <nav className="make-links" aria-label="说明入口">
          <button type="button" onClick={() => navigate('/app/sample')}>作品示例</button>
          <button
            type="button"
            onClick={() => {
              setInfoOpen(infoOpen === 'price' ? null : 'price');
              setNotice('');
            }}
          >
            价格与交付
          </button>
          <button
            type="button"
            onClick={() => {
              setInfoOpen(infoOpen === 'data' ? null : 'data');
              setNotice('');
            }}
          >
            资料说明
          </button>
          <button
            type="button"
            onClick={() => {
              setInfoOpen(infoOpen === 'help' ? null : 'help');
              setNotice('');
            }}
          >
            帮助
          </button>
        </nav>

        {infoOpen && (
          <section className="make-info" role="status">
            <h3>{info?.[infoOpen]?.title ?? '说明'}</h3>
            {(info?.[infoOpen]?.paragraphs ?? ['正在读取…']).map((p) => (
              <p key={p}>{p}</p>
            ))}
            {infoOpen === 'help' && info?.help?.qr && (
              <figure className="make-info__qr">
                <button className="qr-open" type="button" aria-label="放大客服二维码" onClick={() => helpDialog.current?.showModal()}>
                  <img src={info.help.qr} alt="客服二维码" />
                  <span>点击放大 · 扫码联系客服</span>
                </button>
                <dialog ref={helpDialog} className="qr-dialog" aria-label="扫码联系客服"
                  onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
                  <section>
                    <strong>微信扫码联系客服</strong>
                    <div className={info.help.qr === '/brand/enterprise-wechat-poster.jpg' ? 'qr-detail' : undefined}>
                      <img src={info.help.qr} alt="客服微信二维码" />
                    </div>
                    <a href={info.help.qr} target="_blank" rel="noopener noreferrer">查看原图</a>
                    <a href={info.help.qr} download="SUNSHINE-客服.jpg">保存图片</a>
                    <button type="button" onClick={() => helpDialog.current?.close()}>关闭</button>
                  </section>
                </dialog>
              </figure>
            )}
          </section>
        )}
      </aside>
      </div>

      {sheet && (
        <CluePicker
          def={sheet}
          values={clues}
          busy={clueBusy}
          onClose={() => setSheet(null)}
          onClear={() => {
            setClues((c) => {
              const next = { ...c };
              delete next[sheet.id];
              return next;
            });
            setSheet(null);
          }}
          onSave={(values) => {
            setClues((c) => ({ ...c, [sheet.id]: values }));
            setSheet(null);
          }}
          onQuick={() => quickValue(sheet)}
        />
      )}
      {brandSheetOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="企业气味 IP 定制说明"
          onClick={() => setBrandSheetOpen(false)}
        >
          <div className="sheet make-brand-sheet v3-brand" onClick={(e) => e.stopPropagation()}>
            <div className="sheet__handle" aria-hidden="true" />
            <div className="v3-brand__hero">
              <span className="v3-brand__glyph" aria-hidden="true">企</span>
              <div>
                <span className="v3-brand__en">SUNSHINE · BRAND SCENT IP</span>
                <h2>企业气味 IP 定制</h2>
                <p>把品牌基因、空间气质与文化符号，转译成一份可以被记住的嗅觉资产。</p>
              </div>
              <button type="button" className="picker__close v3-brand__close" onClick={() => setBrandSheetOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <div className="v3-brand__scenes">
              {[
                ['商业空间', '门店 · 展厅 · 酒店大堂扩香'],
                ['品牌礼赠', '联名伴手礼 · 会员礼盒'],
                ['活动现场', '发布会 · 快闪 · 艺术展'],
                ['香型档案', '专属香型与版本记录'],
              ].map(([t, d]) => (
                <div key={t} className="v3-brand__scene"><strong>{t}</strong><small>{d}</small></div>
              ))}
            </div>
            <ol className="v3-brand__flow" aria-label="定制流程">
              {['品牌气味诊断', '24 维感觉画像建档', '专属配方打样', '空间与礼赠落地'].map((t, i) => (
                <li key={t}><i>{['壹', '贰', '叁', '肆'][i]}</i><span>{t}</span></li>
              ))}
            </ol>
            <p className="v3-brand__note">企业定制按项目单独沟通，暂不在 App 内下单。</p>
            <button
              type="button"
              className="app-btn app-btn--primary app-btn--block"
              onClick={() => { setBrandSheetOpen(false); setInfoOpen('help'); window.setTimeout(() => document.querySelector('.make-info')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); }}
            >
              联系商务与客服咨询
            </button>
          </div>
        </div>
      )}
      {previewOpen && preview && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="感觉画像预览" onClick={() => setPreviewOpen(false)}>
          <div className="sheet ss-preview" onClick={(e) => e.stopPropagation()}>
            <div className="sheet__handle" aria-hidden="true" />
            <div className="ss-sheet__head ss-preview__head">
              <div>
                <span className="ss-section__en">FREE PREVIEW · 不扣费</span>
                <h2>SUNSHINE 从你的内容里读到了</h2>
              </div>
              <button type="button" className="picker__close" onClick={() => setPreviewOpen(false)} aria-label="关闭"><X size={18} /></button>
            </div>
            <FeelingRadar
              feeling={{ ...(preview.feeling24D ?? {}), ...overrides }}
              compare={overrideCount ? preview.feeling24D : null}
            />
            {highDims({ ...(preview.feeling24D ?? {}), ...overrides }).length > 0 && (
              <div className="ss-highs">
                {highDims({ ...(preview.feeling24D ?? {}), ...overrides }).map((d) => <span key={d}>{DIM_CN[d]}</span>)}
              </div>
            )}
            <p className="ss-stat">读到 {knownCount(preview.feeling24D)} / 24 个方向 · 点任一方向可以修正</p>
            <GroupBands
              feeling={preview.feeling24D}
              origins={preview.feelingOrigins}
              changed={overrides}
              onPick={(d) => setFixing(d)}
            />
            {preview.dimensionEvidence.length > 0 && (
              <>
                <h3 className="ss-sub">每个感觉的依据</h3>
                <EvidenceList evidence={preview.dimensionEvidence} sources={preview.inputSources} limit={5} />
              </>
            )}
            <div className="ss-preview__foot">
              <p>这是感觉画像，不是配方；正式调香会按这个画像{overrideCount ? '（含你的修正）' : ''}选料与配比。</p>
              <button
                type="button"
                className="app-btn app-btn--primary app-btn--block"
                disabled={ctaDisabled || ctaBusy}
                onClick={() => { setPreviewOpen(false); void doMake(); }}
              >
                按这个画像开始调香
              </button>
            </div>
          </div>
        </div>
      )}
      {fixing && preview && (
        <CorrectionSheet
          dim={fixing}
          original={bandOf(preview.feeling24D, fixing)}
          current={overrides[fixing] ?? bandOf(preview.feeling24D, fixing)}
          onSet={(b) => {
            setOverrides((o) => {
              const next = { ...o };
              if (b === bandOf(preview.feeling24D, fixing)) delete next[fixing]; else next[fixing] = b;
              return next;
            });
            setFixing(null);
          }}
          onReset={() => { setOverrides((o) => { const n = { ...o }; delete n[fixing]; return n; }); setFixing(null); }}
          onClose={() => setFixing(null)}
        />
      )}
      {wishModal && (
        <ScentWishModal
          initialPrompt={wishModal.promptText}
          nearestPreset={wishModal.nearestPreset}
          onClose={() => setWishModal(null)}
          onOpenNearest={(preset) => {
            setWishModal(null);
            navigate('/app/market', { state: { openPresetId: preset.preset_id } });
          }}
        />
      )}
      <footer className="brand-official-footer">
        <strong>SUNSHINE PERFUMER · 阳光调香师官方气味实验室</strong>
        <span>每日手工现调 · 专属编号留档</span>
      </footer>
    </AppShell>
  );
}
