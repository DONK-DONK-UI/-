/**
 * 12 支分层预制成品香公开档案（零泄露任何底层原料配比与克重）。
 * 供「气味市集」分层展示与「离线 DEMO 引擎」24D 余弦匹配使用。
 */
import type { AuraKey } from './scent-aura';

export type PresetTier = 'value_pick' | 'luxury_reserve';
export type NoteCategory = '全部' | '木质调' | '茶香调' | '柑橘水生' | '花果调' | '琥珀焚香';

export interface PresetScentPublic {
  preset_id: string;
  name: string;
  tier: PresetTier;
  rank: number;
  badge: string;
  scent_family: Exclude<NoteCategory, '全部'>;
  aura: AuraKey;
  gradient: string;
  accent: string;
  svgKind: 'drop' | 'wave' | 'ember' | 'blossom' | 'tea' | 'moon';
  price_tiers: Record<string, number>;
  starting_price_text: string;
  sweetness_level: 'LOW' | 'MEDIUM' | 'HIGH';
  notes_pyramid: { top: string; heart: string; base: string };
  story: string;
  evidence_refs: string[];
  moods: string[];
  feeling_24d: Record<string, 'LOW' | 'MEDIUM' | 'HIGH'>;
}

export const PRESET_SCENTS_PUBLIC: PresetScentPublic[] = [
  {
    preset_id: 'PRESET-01',
    name: '白茶清欢',
    tier: 'value_pick',
    rank: 1,
    badge: 'TOP 01',
    scent_family: '茶香调',
    aura: 'twilight',
    gradient: 'linear-gradient(145deg, #1C1538 0%, #392A6E 54%, #231B45 100%)',
    accent: '#D2C0FF',
    svgKind: 'tea',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '白毫银针 · 绿佛手柑 · 晨露', heart: '清透白茶 · 鼠尾草 · 柔粉鸢尾', base: '浅色雪松 · 洁净白麝香' },
    story: '热水刚冲进白毫银针，茶烟先起来一点，随后收进干净微凉的雪松和白麝香里，放在书桌旁不抢戏。',
    evidence_refs: ['高通透度与低甜度对应白茶与佛手柑的清润茶烟结构', '高平静度与柔和度由浅雪松与洁净麝香托底'],
    moods: ['独处冥想', '克制茶气', '清透留白'],
    feeling_24d: { calmness: 'HIGH', transparency: 'HIGH', softness: 'HIGH', openness: 'HIGH', freshness: 'HIGH', sweetness: 'LOW', density: 'LOW', richness: 'LOW', darkness: 'LOW' },
  },
  {
    preset_id: 'PRESET-02',
    name: '海盐与柑橘',
    tier: 'value_pick',
    rank: 2,
    badge: 'TOP 02',
    scent_family: '柑橘水生',
    aura: 'mist',
    gradient: 'linear-gradient(145deg, #0D2638 0%, #184866 54%, #103044 100%)',
    accent: '#8BD8F5',
    svgKind: 'wave',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '青皮柑橘 · 海盐微风 · 柠檬叶', heart: '清透鼠尾草 · 露水 · 浅白茶', base: '浮木 · 洁净矿物麝香' },
    story: '像傍晚开窗迎面吹来的那阵海风，青橘皮的脆亮酸香很快散开，留下微咸清爽的浮木尾韵。',
    evidence_refs: ['高清新感与开阔感匹配青皮柑橘与海盐空气感', '微湿润与低甜度避免水生调发闷甜腻'],
    moods: ['清爽', '少年感', '微咸海风'],
    feeling_24d: { freshness: 'HIGH', openness: 'HIGH', brightness: 'HIGH', wetness: 'HIGH', coolness: 'HIGH', airiness: 'HIGH', sweetness: 'LOW', density: 'LOW', darkness: 'LOW' },
  },
  {
    preset_id: 'PRESET-03',
    name: '白桃乌龙',
    tier: 'value_pick',
    rank: 3,
    badge: 'TOP 03',
    scent_family: '花果调',
    aura: 'pink',
    gradient: 'linear-gradient(145deg, #3B1829 0%, #6E2D4C 54%, #471D32 100%)',
    accent: '#FABBD4',
    svgKind: 'blossom',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '脆白桃 · 粉红葡萄柚', heart: '炭焙乌龙茶 · 浅栀子', base: '柔润白麝香 · 浅檀木' },
    story: '不是糖浆桃子味，而是刚剥开脆桃皮时混着一点乌龙茶汤的清甜，日常放卧室很讨喜。',
    evidence_refs: ['适度甜感与花果调由脆白桃与浅栀子呈现', '明亮度与柔和度平衡茶汤底蕴'],
    moods: ['清甜茶果', '轻盈日常', '卧室首选'],
    feeling_24d: { floral: 'HIGH', sweetness: 'MEDIUM', brightness: 'HIGH', softness: 'HIGH', freshness: 'HIGH', intimacy: 'HIGH', darkness: 'LOW', sharpness: 'LOW' },
  },
  {
    preset_id: 'PRESET-04',
    name: '小院金桂',
    tier: 'value_pick',
    rank: 4,
    badge: 'TOP 04',
    scent_family: '花果调',
    aura: 'sunset',
    gradient: 'linear-gradient(145deg, #33200C 0%, #663E14 54%, #3D260E 100%)',
    accent: '#FAD682',
    svgKind: 'blossom',
    price_tiers: { '10ml': 9.9, '30ml': 22.9, '50ml': 32.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'HIGH',
    notes_pyramid: { top: '秋橘皮 · 蜜杏 · 晚风清露', heart: '满树金桂 · 炭焙乌龙', base: '暖蜂蜜 · 绒面革 · 浅木' },
    story: '秋分前后推开小院木门时闻到的那阵暖甜，金桂带着一点蜜杏与晒过太阳的棉被气息。',
    evidence_refs: ['温暖感与甜感对应金桂与暖蜂蜜主调', '丰厚感与亲密感带来秋日小院的安定包裹'],
    moods: ['秋日暖甜', '治愈归属', '温柔花茶'],
    feeling_24d: { warmth: 'HIGH', floral: 'HIGH', sweetness: 'HIGH', richness: 'HIGH', intimacy: 'HIGH', softness: 'HIGH', coolness: 'LOW', distance: 'LOW' },
  },
  {
    preset_id: 'PRESET-05',
    name: '雨后松林',
    tier: 'value_pick',
    rank: 5,
    badge: 'TOP 05',
    scent_family: '木质调',
    aura: 'forest',
    gradient: 'linear-gradient(145deg, #0C2E20 0%, #185A3E 54%, #103D2A 100%)',
    accent: '#8CECC3',
    svgKind: 'drop',
    price_tiers: { '10ml': 9.9, '30ml': 24.9, '50ml': 35.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '冷杉针叶 · 雨后青苔', heart: '湿润松林 · 淡淡柏木', base: '干爽雪松 · 岩兰草' },
    story: '雨刚停时走在松树林里，空气湿润微凉，脚下松针和干爽雪松木味把心里的噪点慢慢收住。',
    evidence_refs: ['高木质、清冷与低甜精准锁定松林雪松结构', '绿意与平静来自冷杉针叶与岩兰草根系'],
    moods: ['沉静', '雨后松木', '低甜不腻'],
    feeling_24d: { woodiness: 'HIGH', coolness: 'HIGH', calmness: 'HIGH', greenness: 'HIGH', dryness: 'HIGH', transparency: 'HIGH', sweetness: 'LOW', floral: 'LOW', warmth: 'LOW' },
  },
  {
    preset_id: 'PRESET-06',
    name: '白衬衫皂感',
    tier: 'value_pick',
    rank: 6,
    badge: 'TOP 06',
    scent_family: '茶香调',
    aura: 'mist',
    gradient: 'linear-gradient(145deg, #102B2C 0%, #1E4F52 54%, #133638 100%)',
    accent: '#A9E6E2',
    svgKind: 'tea',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '洁净醛香 · 苦橙叶', heart: '晒干棉麻 · 铃兰微风', base: '白麝香 · 浅灰琥珀' },
    story: '像刚熨好的纯棉白衬衫，干净、利落、没有一点黏腻甜尾，适合放在玄关或办公桌。',
    evidence_refs: ['高轻盈与干爽呈现晒干棉麻的洁净皂感', '低甜低厚重保证全天扩香不腻人'],
    moods: ['洁净皂感', '晒干棉麻', '利落通透'],
    feeling_24d: { airiness: 'HIGH', dryness: 'HIGH', freshness: 'HIGH', transparency: 'HIGH', brightness: 'HIGH', sweetness: 'LOW', density: 'LOW', earthiness: 'LOW', darkness: 'LOW' },
  },
  {
    preset_id: 'PRESET-07',
    name: '冬夜壁炉琥珀',
    tier: 'luxury_reserve',
    rank: 7,
    badge: '高奢典藏',
    scent_family: '琥珀焚香',
    aura: 'amber',
    gradient: 'linear-gradient(145deg, #2B1910 0%, #54301B 54%, #341E12 100%)',
    accent: '#F4C07A',
    svgKind: 'ember',
    price_tiers: { '30ml': 59, '50ml礼盒': 99 },
    starting_price_text: '¥59 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '粉红胡椒 · 烤松针 · 微辛肉桂', heart: '壁炉烟熏木 · 愈创木', base: '暖琥珀 · 香草豆荚 · 安息香脂' },
    story: '下雪夜里山间木屋的壁炉，老松木烧得噼啪响，烟熏木味裹着温厚琥珀与树脂暖意。',
    evidence_refs: ['高温暖度与厚重感由暖琥珀与安息香脂构筑', '烟熏木质与辛香开场形成冬夜壁炉的包裹层次'],
    moods: ['温暖包裹', '微醺木火', '冬夜壁炉'],
    feeling_24d: { warmth: 'HIGH', density: 'HIGH', richness: 'HIGH', woodiness: 'HIGH', intimacy: 'HIGH', darkness: 'HIGH', coolness: 'LOW', wetness: 'LOW', airiness: 'LOW' },
  },
  {
    preset_id: 'PRESET-08',
    name: '微醺玫瑰与雪松',
    tier: 'luxury_reserve',
    rank: 8,
    badge: '高奢典藏',
    scent_family: '花果调',
    aura: 'pink',
    gradient: 'linear-gradient(145deg, #3B1829 0%, #6E2D4C 54%, #471D32 100%)',
    accent: '#FABBD4',
    svgKind: 'moon',
    price_tiers: { '30ml': 68, '50ml礼盒': 108 },
    starting_price_text: '¥68 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '微醺香槟 · 粉红胡椒 · 荔枝', heart: '带露大马士革玫瑰 · 牡丹', base: '干爽雪松 · 羊绒木 · 丝绒麝香' },
    story: '带露玫瑰没往甜腻里走，底下垫了一层干燥冷冽的雪松木骨，微醺又克制。',
    evidence_refs: ['花香与木质交织出克制而不俗气的玫瑰木骨', '暗夜张力适合夜晚独处或约会空间'],
    moods: ['浪漫微醺', '丝绒玫瑰', '轻熟克制'],
    feeling_24d: { floral: 'HIGH', intimacy: 'HIGH', darkness: 'HIGH', woodiness: 'MEDIUM', softness: 'HIGH', tension: 'HIGH', sweetness: 'MEDIUM', sharpness: 'LOW' },
  },
  {
    preset_id: 'PRESET-09',
    name: '深林檀木焚香',
    tier: 'luxury_reserve',
    rank: 9,
    badge: '高奢典藏',
    scent_family: '木质调',
    aura: 'forest',
    gradient: 'linear-gradient(145deg, #092117 0%, #154230 54%, #0D291E 100%)',
    accent: '#E6C783',
    svgKind: 'drop',
    price_tiers: { '30ml': 78, '50ml礼盒': 128 },
    starting_price_text: '¥78 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '黑胡椒 · 干爽柏木', heart: '乳香 · 没药 · 古刹焚香', base: '老山檀香 · 岩兰草' },
    story: '乳香和老山檀木沉得很稳，一点点干爽的庙宇焚香气息，让人一下子静下来。',
    evidence_refs: ['高平静、高木质与低甜对应檀木焚香骨架', '距离感与泥土根系感营造冥想空间氛围'],
    moods: ['禅意焚香', '老山檀木', '定心冥想'],
    feeling_24d: { woodiness: 'HIGH', calmness: 'HIGH', distance: 'HIGH', dryness: 'HIGH', earthiness: 'HIGH', darkness: 'HIGH', sweetness: 'LOW', floral: 'LOW', wetness: 'LOW' },
  },
  {
    preset_id: 'PRESET-10',
    name: '旧书店与皮革木',
    tier: 'luxury_reserve',
    rank: 10,
    badge: '高奢典藏',
    scent_family: '木质调',
    aura: 'amber',
    gradient: 'linear-gradient(145deg, #241913 0%, #483226 54%, #2B1F18 100%)',
    accent: '#E2BA82',
    svgKind: 'drop',
    price_tiers: { '30ml': 68, '50ml礼盒': 108 },
    starting_price_text: '¥68 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '微凉佛手柑 · 淡淡油墨', heart: '泛黄纸页 · 绒面皮革', base: '雪松书架 · 广藿香' },
    story: '推开老书店木门时闻到的旧纸、油墨与绒面皮革味，带着一点广藿香的微苦书卷气。',
    evidence_refs: ['干爽、木质与大地感还原旧纸与雪松书架', '低甜与低鲜活突出复古静谧质地'],
    moods: ['书卷气', '绒面皮革', '复古木架'],
    feeling_24d: { woodiness: 'HIGH', dryness: 'HIGH', earthiness: 'HIGH', calmness: 'HIGH', opacity: 'HIGH', darkness: 'MEDIUM', sweetness: 'LOW', wetness: 'LOW' },
  },
  {
    preset_id: 'PRESET-11',
    name: '星夜冷杉龙涎',
    tier: 'luxury_reserve',
    rank: 11,
    badge: '高奢典藏',
    scent_family: '柑橘水生',
    aura: 'galaxy',
    gradient: 'linear-gradient(145deg, #0E172E 0%, #1F3263 54%, #121D3A 100%)',
    accent: '#B9D2FF',
    svgKind: 'wave',
    price_tiers: { '30ml': 78, '50ml礼盒': 128 },
    starting_price_text: '¥78 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '冷冽银杉 · 青柠皮', heart: '海洋矿物 · 杜松子', base: '龙涎醚 · 冷杉木' },
    story: '像深夜抬头看见银河时的冷空气，杜松子和银杉针叶透着清冽，底层是干净绵长的龙涎醚。',
    evidence_refs: ['高冷冽、距离感与通透感构筑星夜清冷气场', '低甜度搭配龙涎醚，留香持久且具沙龙辨识度'],
    moods: ['星夜冷冽', '龙涎醚', '高冷疏离'],
    feeling_24d: { coolness: 'HIGH', distance: 'HIGH', transparency: 'HIGH', sharpness: 'HIGH', openness: 'HIGH', woodiness: 'MEDIUM', sweetness: 'LOW', warmth: 'LOW' },
  },
  {
    preset_id: 'PRESET-12',
    name: '暮色咖啡沉香',
    tier: 'luxury_reserve',
    rank: 12,
    badge: '高奢典藏',
    scent_family: '琥珀焚香',
    aura: 'amber',
    gradient: 'linear-gradient(145deg, #1F140E 0%, #3E281C 54%, #261810 100%)',
    accent: '#DFB172',
    svgKind: 'ember',
    price_tiers: { '30ml': 88, '50ml礼盒': 138 },
    starting_price_text: '¥88 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '深烘咖啡豆 · 小豆蔻', heart: '乌木沉香 · 烤可可', base: '暗琥珀 · 黑檀木' },
    story: '深烘咖啡豆的微苦先出来，很快被乌木沉香和暗琥珀接住，厚实、深邃、很有主理人压场感。',
    evidence_refs: ['高暗沉度、高丰厚感与木质对应咖啡沉香结构', '低甜微苦呈现深邃沙龙质感'],
    moods: ['深烘咖啡', '乌木沉香', '主理人压场'],
    feeling_24d: { darkness: 'HIGH', density: 'HIGH', richness: 'HIGH', woodiness: 'HIGH', warmth: 'HIGH', tension: 'HIGH', sweetness: 'LOW', airiness: 'LOW', brightness: 'LOW' },
  },
  {
    preset_id: 'PRESET-13',
    name: '空山禅茶',
    tier: 'value_pick',
    rank: 13,
    badge: '人气新香',
    scent_family: '茶香调',
    aura: 'forest',
    gradient: 'linear-gradient(145deg, #102B22 0%, #1F5140 54%, #13362B 100%)',
    accent: '#9EE0C5',
    svgKind: 'tea',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '青翠茶芽 · 微凉山雾', heart: '全季禅茶 · 焙火乌龙', base: '干爽雪松 · 静谧木韵' },
    story: '全季大堂那种一进门就让人安静下来的禅茶底子，加了一点干爽雪松收尾，放宿舍或书房特别稳心。',
    evidence_refs: ['高平静度与低甜度对应全季禅茶与微苦茶芽结构', '清透木质收尾适合独处阅读、复习与午后静心'],
    moods: ['全季禅茶', '清苦稳心', '书桌静气'],
    feeling_24d: { calmness: 'HIGH', transparency: 'HIGH', woodiness: 'HIGH', dryness: 'HIGH', freshness: 'HIGH', openness: 'HIGH', sweetness: 'LOW', density: 'LOW', richness: 'LOW', tension: 'LOW' },
  },
  {
    preset_id: 'PRESET-14',
    name: '夏夜栀子茉莉',
    tier: 'value_pick',
    rank: 14,
    badge: '人气新香',
    scent_family: '花果调',
    aura: 'pink',
    gradient: 'linear-gradient(145deg, #213626 0%, #3F694A 54%, #28422F 100%)',
    accent: '#E9F2C9',
    svgKind: 'blossom',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '清润橙花 · 晚风露水', heart: '含露栀子花 · 银泉茉莉', base: '洁净白花尾韵 · 轻柔绿意' },
    story: '夏夜路过花坛闻到的那种干净白花香，栀子带一点水灵绿意，茉莉和橙花托在后面，清甜不发腻。',
    evidence_refs: ['花香与柔和度由栀子花与银泉茉莉呈现水灵白花层次', '橙花提亮避免白花调发闷发晕'],
    moods: ['水灵白花', '夏夜晚风', '清甜干净'],
    feeling_24d: { floral: 'HIGH', freshness: 'HIGH', softness: 'HIGH', brightness: 'HIGH', intimacy: 'HIGH', sweetness: 'MEDIUM', darkness: 'LOW', sharpness: 'LOW', density: 'LOW' },
  },
  {
    preset_id: 'PRESET-15',
    name: '青梅煮茶',
    tier: 'value_pick',
    rank: 15,
    badge: '人气新香',
    scent_family: '茶香调',
    aura: 'mist',
    gradient: 'linear-gradient(145deg, #143326 0%, #2B664B 54%, #1A402F 100%)',
    accent: '#C4F0A8',
    svgKind: 'tea',
    price_tiers: { '10ml': 9.9, '30ml': 22.9, '50ml': 32.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '脆青梅 · 鲜爽煎茶', heart: '龙井绿茶 · 微酸果香', base: '清雅柏木 · 干净茶尾' },
    story: '酸甜爽口的青梅撞进热气腾腾的绿茶汤，后端有一点点柏木收口，闻着解腻提神，越闻越上头。',
    evidence_refs: ['鲜活绿意与微酸果感来自梅子煎茶与龙井绿茶', '柏木轻收尾让茶果香更耐闻不甜腻'],
    moods: ['青梅果茶', '解腻提神', '鲜爽绿意'],
    feeling_24d: { freshness: 'HIGH', greenness: 'HIGH', brightness: 'HIGH', transparency: 'HIGH', airiness: 'HIGH', sweetness: 'MEDIUM', darkness: 'LOW', density: 'LOW', richness: 'LOW' },
  },
  {
    preset_id: 'PRESET-16',
    name: '云端酒店大堂',
    tier: 'luxury_reserve',
    rank: 16,
    badge: '高奢典藏',
    scent_family: '木质调',
    aura: 'amber',
    gradient: 'linear-gradient(145deg, #241D14 0%, #4E3E2A 54%, #2E251A 100%)',
    accent: '#F0D399',
    svgKind: 'moon',
    price_tiers: { '30ml': 68, '50ml礼盒': 108 },
    starting_price_text: '¥68 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '清雅佛手柑 · 酒店白茶', heart: '香格里拉典藏 · 丽思卡尔顿木香', base: '干爽雪松 · 沉稳高定木质' },
    story: '推开五星酒店旋转门迎面而来的高级感，香格里拉的温润加上丽思卡尔顿的冷冽木质，放客厅或卧室立刻显质感。',
    evidence_refs: ['高开阔感与木质结构复刻五星级酒店大堂高级空间香', '雪松兜底让留香立体持久、沉稳大气'],
    moods: ['五星酒店', '大气空间', '沉稳木质'],
    feeling_24d: { openness: 'HIGH', woodiness: 'HIGH', calmness: 'HIGH', richness: 'HIGH', warmth: 'MEDIUM', distance: 'HIGH', sweetness: 'LOW', sharpness: 'LOW' },
  },
  {
    preset_id: 'PRESET-17',
    name: '深夜好眠薰衣草',
    tier: 'value_pick',
    rank: 17,
    badge: '人气新香',
    scent_family: '木质调',
    aura: 'twilight',
    gradient: 'linear-gradient(145deg, #1E1938 0%, #3D326E 54%, #272047 100%)',
    accent: '#D5C6FF',
    svgKind: 'moon',
    price_tiers: { '10ml': 9.9, '30ml': 19.9, '50ml': 29.9 },
    starting_price_text: '¥9.9 起',
    sweetness_level: 'LOW',
    notes_pyramid: { top: '舒缓草本薰衣草 · 晚风', heart: '柔润香草 · 轻木质', base: '沉稳雪松 · 安心眠意' },
    story: '不是刺鼻的廉价花露水薰衣草，加了天然香草和雪松把草本味揉软，晚上放床头特别容易把紧绷神经松下来。',
    evidence_refs: ['高平静度与柔和度由薰衣草与香草精油舒缓搭配', '雪松木质托底营造安稳助眠的卧室氛围'],
    moods: ['床头助眠', '柔和草本', '放松神经'],
    feeling_24d: { calmness: 'HIGH', softness: 'HIGH', intimacy: 'HIGH', warmth: 'MEDIUM', woodiness: 'MEDIUM', sweetness: 'LOW', sharpness: 'LOW', tension: 'LOW' },
  },
  {
    preset_id: 'PRESET-18',
    name: '轻甜小苍兰邂逅',
    tier: 'luxury_reserve',
    rank: 18,
    badge: '高奢典藏',
    scent_family: '花果调',
    aura: 'pink',
    gradient: 'linear-gradient(145deg, #3D1C2B 0%, #753753 54%, #4D2436 100%)',
    accent: '#FFD1E3',
    svgKind: 'blossom',
    price_tiers: { '30ml': 59, '50ml礼盒': 99 },
    starting_price_text: '¥59 起',
    sweetness_level: 'MEDIUM',
    notes_pyramid: { top: '清脆英国梨 · 初绽小苍兰', heart: '温柔白花 · 柔粉花束', base: '优雅邂逅尾韵 · 洁净广藿木香' },
    story: '多汁清脆的梨子混着刚摘的小苍兰，后段带一点邂逅的温柔高级脂粉木香，女生宿舍和梳妆台闭眼入不踩雷。',
    evidence_refs: ['明亮花果与轻甜层次由英梨小苍兰与小苍兰叠加', '邂逅尾韵提升整体留香质感与温柔氛围'],
    moods: ['英梨小苍兰', '温柔邂逅', '轻甜气质'],
    feeling_24d: { floral: 'HIGH', brightness: 'HIGH', softness: 'HIGH', sweetness: 'MEDIUM', intimacy: 'HIGH', airiness: 'HIGH', darkness: 'LOW', sharpness: 'LOW' },
  },
];

const BAND_SCORE: Record<string, number> = { LOW: 0.15, MEDIUM: 0.5, HIGH: 0.85, UNKNOWN: 0.5 };

const PRESET_KEYWORDS: Record<string, string[]> = {
  'PRESET-01': ['白茶', '清欢', '白毫', '银针'],
  'PRESET-02': ['海盐', '柑橘', '海风', '佛手柑', '青橘'],
  'PRESET-03': ['白桃', '乌龙', '蜜桃'],
  'PRESET-04': ['桂花', '金桂', '小院'],
  'PRESET-05': ['松林', '雨后', '雪松', '松木'],
  'PRESET-06': ['白衬衫', '皂感', '棉麻', '洗衣'],
  'PRESET-07': ['壁炉', '冬夜', '琥珀', '烟熏'],
  'PRESET-08': ['玫瑰', '微醺', '香槟'],
  'PRESET-09': ['檀木', '焚香', '乳香', '寺庙'],
  'PRESET-10': ['旧书店', '皮革', '书页', '广藿'],
  'PRESET-11': ['星夜', '冷杉', '龙涎', '银河'],
  'PRESET-12': ['咖啡', '沉香', '乌木'],
  'PRESET-13': ['禅茶', '空山', '全季'],
  'PRESET-14': ['栀子', '茉莉', '夏夜'],
  'PRESET-15': ['青梅', '煎茶', '煮茶', '梅子'],
  'PRESET-16': ['酒店大堂', '香格里拉', '丽思卡尔顿', '五星酒店'],
  'PRESET-17': ['薰衣草', '好眠', '助眠', '安睡'],
  'PRESET-18': ['小苍兰', '英梨', '邂逅'],
};

const NICHE_UNCOVERED_KEYWORDS = [
  '榴莲', '烤红薯', '红薯', '中药', '艾草', '机油', '汽油', '爆米花',
  '奶茶', '奶油蛋糕', '蛋糕', '割草机', '臭豆腐', '螺蛳粉', '香菜', '火锅',
];

export type PresetMatchResult =
  | {
      matchStatus: 'MATCHED';
      preset: PresetScentPublic;
      score: number;
    }
  | {
      matchStatus: 'UNMATCHED_DEVELOPING';
      nearestPreset: PresetScentPublic;
      score: number;
      reason: string;
    };

export function matchPresetByFeeling(
  feeling: Record<string, string>,
  text = '',
): PresetMatchResult {
  const lowSweet =
    String(feeling.sweetness ?? 'UNKNOWN').toUpperCase() === 'LOW'
    || /(不要甜|不甜|低甜|别太甜|无甜)/.test(text);
  const candidates = lowSweet
    ? PRESET_SCENTS_PUBLIC.filter((p) => p.sweetness_level !== 'HIGH')
    : PRESET_SCENTS_PUBLIC;
  const pool = candidates.length ? candidates : PRESET_SCENTS_PUBLIC;
  const dims = Object.keys(PRESET_SCENTS_PUBLIC[0].feeling_24d);

  // 1. 关键词直击（未触发极小众关键词时）
  const hitNiche = NICHE_UNCOVERED_KEYWORDS.find((k) => text.includes(k));
  const keywordHit = !hitNiche
    ? pool.find((p) => (PRESET_KEYWORDS[p.preset_id] ?? []).some((kw) => text.includes(kw)))
    : undefined;

  const scored = pool.map((p) => {
    let dot = 0; let na = 0; let nb = 0;
    for (const d of dims) {
      const va = BAND_SCORE[String(feeling[d] ?? 'MEDIUM').toUpperCase()] ?? 0.5;
      const vb = BAND_SCORE[p.feeling_24d[d] ?? 'MEDIUM'] ?? 0.5;
      dot += va * vb; na += va * va; nb += vb * vb;
    }
    const score = na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
    return { preset: p, score };
  }).sort((a, b) => b.score - a.score);

  let best = scored[0];
  for (const item of scored.slice(1)) {
    if (best.score - item.score < 0.03 && item.preset.tier === 'value_pick' && best.preset.tier !== 'value_pick') {
      best = item;
      break;
    }
  }

  if (keywordHit) {
    return { matchStatus: 'MATCHED', preset: keywordHit, score: Number(Math.max(best.score, 0.92).toFixed(4)) };
  }

  if (hitNiche || best.score < 0.42) {
    return {
      matchStatus: 'UNMATCHED_DEVELOPING',
      nearestPreset: best.preset,
      score: Number(best.score.toFixed(4)),
      reason: hitNiche ? `检测到暂无对应成品香的小众灵感「${hitNiche}」` : '当前 12 支成品香匹配度低于阈值 0.42',
    };
  }

  return { matchStatus: 'MATCHED', preset: best.preset, score: Number(best.score.toFixed(4)) };
}

/** 根据凭证号或作品名反查对应的预制成品香公开档案（供结果页展示规格与摊位取香编号）。 */
export function findPresetByCertificateOrName(
  certificateId?: string | null,
  name?: string | null,
): PresetScentPublic | null {
  const cert = String(certificateId || '').toUpperCase();
  const idMatch = cert.match(/PRESET-\d{2}/);
  if (idMatch) {
    const byId = PRESET_SCENTS_PUBLIC.find((p) => p.preset_id === idMatch[0]);
    if (byId) return byId;
  }
  const title = String(name || '');
  if (title) {
    const byName = PRESET_SCENTS_PUBLIC.find((p) => title.includes(p.name));
    if (byName) return byName;
  }
  return null;
}
