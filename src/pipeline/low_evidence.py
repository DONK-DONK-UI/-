"""Model-independent screening for LOW evidence using positive cue families."""
from __future__ import annotations

import re

LOW_EVIDENCE_POLICY_VERSION = "LOW_POSITIVE_CUE_V2"

# Cues describe an observed low-end or opposing-pole feature. Absence of an
# expected object is deliberately not a cue. Keep these anchored to the project
# ontology; they are a screening rule, not proof that the visual observation is true.
_LOW_CUES: dict[str, tuple[str, ...]] = {
    "airiness": (r"狭窄(?:的)?空间", r"局促", r"拥挤", r"密集排列", r"四周围合", r"视野受阻", r"空间压缩"),
    "brightness": (r"整体昏暗", r"低照度", r"暗部占主导", r"大面积阴影", r"曝光偏低",
                   r"(?:白色|明亮|高亮).{0,8}(?:只占|占画面很小|比例很小|区域很小)"),
    "calmness": (r"急促动作", r"紧绷姿态", r"尖锐折线", r"强烈对比冲突", r"不规则尖角"),
    "coolness": (r"暖黄(?:色)?主调", r"橙红(?:色)?主调", r"暖色灯光", r"暖色光源"),
    "darkness": (r"明亮(?:的)?环境", r"强光照射", r"高亮区域占主导", r"浅色占主导", r"过度曝光"),
    "density": (r"大面积留白", r"元素稀疏排列", r"间距宽阔", r"空旷(?:场景|空间)?"),
    "distance": (r"近距离(?:拍摄|直视|镜头)", r"近景特写", r"面部占据画面大部分", r"主体贴近镜头"),
    "dryness": (r"积水", r"水珠(?:附着|凝结)?", r"湿润表面", r"水雾凝结", r"潮湿织物"),
    "earthiness": (r"光滑金属表面", r"玻璃(?:表面|器皿)", r"塑料表面", r"规整工业制品"),
    "floral": (r"机械结构", r"电子设备(?:占主导|为主)", r"金属构造", r"工业几何图形"),
    "freshness": (r"(?:枯萎(?:的)?(?:叶片|花朵|植物)|(?:叶片|花朵|植物)枯萎)", r"褐变(?:叶片|植被)", r"干枯(?:叶片|草木)", r"锈蚀", r"积尘", r"明显褪色", r"陈旧破损"),
    "greenness": (r"枯黄(?:叶片|植被|草木)", r"褐色植被", r"干枯(?:叶片|草木)", r"水泥墙面占主导", r"金属器件占主导"),
    "intimacy": (r"远景(?:人物|主体)", r"主体位于画面远处", r"广角远距离拍摄", r"主体与镜头距离较远"),
    "opacity": (r"透明玻璃", r"清澈水体", r"可透视的薄纱", r"视线穿过(?:玻璃|薄纱)"),
    "openness": (r"狭窄(?:的)?空间", r"封闭构图", r"四周围合", r"地平线受阻", r"视野被遮挡", r"边缘裁切造成局促", r"空间压缩"),
    "richness": (r"元素稀少", r"大面积留白", r"细节单一", r"极简且缺少层次"),
    "sharpness": (r"明显虚焦", r"边缘模糊", r"轮廓柔化", r"低对比渐变", r"圆润曲线"),
    "softness": (r"尖锐折线", r"硬直边缘", r"锯齿轮廓", r"高反差锐利边界"),
    "sweetness": (r"苦涩(?:气味|口感|意象)", r"酸涩(?:气味|口感|意象)", r"辛辣(?:气味|意象)"),
    "tension": (r"姿态放松", r"肩颈松弛", r"倚靠姿势", r"肢体舒展", r"动作舒缓", r"平缓圆润线条"),
    "transparency": (r"不透光", r"不透明材质", r"实体遮挡", r"密实织物", r"视线被.{0,4}遮挡"),
    "warmth": (r"冷蓝(?:色)?主调", r"冷白灯光", r"冰冷金属质感", r"蓝灰色占主导"),
    "wetness": (r"干裂地面", r"龟裂表面", r"干燥粉尘", r"枯干土壤", r"干燥织物"),
    "woodiness": (r"金属器件占主导", r"玻璃材质占主导", r"混凝土结构占主导", r"塑料制品占主导"),
}
_LOW_RATIONALE_CUES: dict[str, tuple[str, ...]] = {
    "airiness": (r"狭窄", r"局促", r"拥挤", r"密集", r"围合", r"受阻", r"压缩", r"通气感低", r"通风感低", r"不轻盈"),
    "brightness": (r"昏暗", r"低照度", r"阴影", r"曝光偏低", r"(?:亮度|明亮线索|高亮区域).{0,12}(?:偏低|占比小|面积小|很小|有限)"),
    "calmness": (r"急促", r"紧绷", r"尖锐折线", r"对比冲突", r"躁动", r"不安"),
    "coolness": (r"暖黄色", r"橙红主调", r"暖色灯光", r"暖色光源", r"暖调"),
    "darkness": (r"明亮环境", r"高亮区域", r"强光", r"浅色主导", r"过度曝光"),
    "density": (r"留白", r"稀疏", r"空旷", r"间距宽阔", r"不拥挤"),
    "distance": (r"近距离", r"近景", r"特写", r"贴近", r"近场"),
    "dryness": (r"积水", r"水珠", r"湿润表面", r"水雾", r"潮湿"),
    "earthiness": (r"光滑金属", r"玻璃表面", r"塑料表面", r"工业制品", r"工业质感"),
    "floral": (r"机械结构", r"电子设备", r"金属构造", r"工业几何"),
    "freshness": (r"枯萎", r"褐变", r"干枯", r"锈蚀", r"积尘", r"褪色", r"陈旧", r"破损"),
    "greenness": (r"枯黄", r"褐色植被", r"干枯", r"水泥墙面", r"金属器件"),
    "intimacy": (r"远景", r"远处", r"远距离", r"广角远距"),
    "opacity": (r"透明玻璃", r"清澈水体", r"薄纱透视", r"视线穿过", r"清透"),
    "openness": (r"封闭", r"围合", r"遮挡", r"压缩", r"局促", r"压迫", r"收缩"),
    "richness": (r"元素稀少", r"大面积留白", r"细节单一", r"层次少", r"极简"),
    "sharpness": (r"虚焦", r"模糊", r"柔化", r"低对比渐变", r"圆润曲线"),
    "softness": (r"尖锐折线", r"硬直边缘", r"锯齿轮廓", r"锐利边界"),
    "sweetness": (r"苦涩", r"酸涩", r"辛辣"),
    "tension": (r"放松", r"松弛", r"舒缓", r"平和", r"静止", r"平缓圆润"),
    "transparency": (r"不透光", r"不透明", r"实体遮挡", r"密实织物", r"难以穿透"),
    "warmth": (r"冷蓝", r"冷白灯光", r"冰冷金属", r"蓝灰色"),
    "wetness": (r"干裂", r"龟裂", r"干燥粉尘", r"枯干土壤", r"干燥织物"),
    "woodiness": (r"金属器件", r"玻璃材质", r"混凝土结构", r"塑料制品"),
}
_NEGATED_PREFIX = re.compile(r"(?:没有|未见|缺少|缺乏|不见|并无|不存在|未发现|看不到|几乎无|少量|并不|并非|不是|不|未)")


def _has_positive_cue(patterns: tuple[str, ...] | None, text: str) -> bool:
    if not patterns or not isinstance(text, str):
        return False
    for pattern in patterns:
        for match in re.finditer(pattern, text):
            clause_start = max(text.rfind(mark, 0, match.start()) for mark in "，。；;！？\n") + 1
            prefix = text[clause_start:match.start()]
            if not _NEGATED_PREFIX.search(prefix[-16:]):
                return True
    return False


def positive_low_cue(dimension: str, observation: str, rationale: str) -> bool:
    """Screen for an observed positive cue and a rationale tied to that dimension."""
    return (
        _has_positive_cue(_LOW_CUES.get(dimension), observation)
        and _has_positive_cue(_LOW_RATIONALE_CUES.get(dimension), rationale)
    )
