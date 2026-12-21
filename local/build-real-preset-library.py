# -*- coding: utf-8 -*-
"""
生成真实采购原料库存清单 REAL_PURCHASED_MATERIALS.json，
并将 PRESET_SCENTS_LIBRARY.json 全面更新为 18 支 100% 真实可调成品香（带 10ml/30ml/50ml 精准克数/滴数与 SOP）。
"""
import json
from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "src" / "pipeline" / "knowledge"
MATERIALS_PATH = KNOWLEDGE_DIR / "REAL_PURCHASED_MATERIALS.json"
PRESETS_PATH = KNOWLEDGE_DIR / "PRESET_SCENTS_LIBRARY.json"

# 1. 真实采购原料库（31 瓶 / 29 种去重香型 + 扩香载体）
NVT_NAMES = ["小苍兰", "薰衣草", "沉香", "橙花", "玫瑰", "白桃", "禅茶", "香格里拉", "檀香", "古龙"]
WY_NAMES = ["柏木精油", "香草精油", "雪松精油"]
DY_NAMES = [
    "白桃乌龙", "英梨小苍兰", "蓝风铃", "栀子花", "香格里拉", "威斯汀白茶",
    "全季禅茶", "丽思卡尔顿", "龙井绿茶", "酒店白茶", "邂逅", "乌木檀香",
    "银泉茉莉", "颐和金桂", "梅子煎茶", "可可小姐", "海盐鼠尾草", "薰衣草",
]

materials = []
for i, name in enumerate(NVT_NAMES, 1):
    materials.append({
        "material_id": f"MAT-NVT-{i:02d}",
        "name": name,
        "supplier": "诺维塔",
        "type": "compound_oil",
        "bottle_volume_ml": 10,
        "initial_stock_ml": 10,
        "unit_price_cny": 1.50,
    })

for i, name in enumerate(WY_NAMES, 1):
    materials.append({
        "material_id": f"MAT-WY-{i:02d}",
        "name": name,
        "supplier": "广州物源",
        "type": "essential_oil",
        "bottle_volume_ml": 10,
        "initial_stock_ml": 10,
        "unit_price_cny": 5.33,
    })

for i, name in enumerate(DY_NAMES, 1):
    materials.append({
        "material_id": f"MAT-DY-{i:02d}",
        "name": name,
        "supplier": "抖音店",
        "type": "compound_oil",
        "bottle_volume_ml": 10,
        "initial_stock_ml": 10,
        "unit_price_cny": 3.99,
    })

carrier = {
    "material_id": "CARRIER-MMB",
    "name": "无火香薰挥发液（MMB/DPM）",
    "supplier": "标准无火香薰扩香基液",
    "type": "carrier",
    "carrier_ratio_pct": 85,
    "concentrate_ratio_pct": 15,
    "grams_per_drop": 0.03,
}

unique_scent_names = sorted({m["name"] for m in materials})
materials_doc = {
    "schema_version": "REAL_PURCHASED_MATERIALS_V1",
    "summary": {
        "total_bottles": len(materials),
        "unique_scent_count": len(unique_scent_names),
        "duplicate_scent_names": sorted(
            n for n in unique_scent_names
            if sum(1 for m in materials if m["name"] == n) > 1
        ),
        "default_concentrate_ratio_pct": 15,
        "default_carrier_ratio_pct": 85,
        "grams_per_drop": 0.03,
    },
    "carrier": carrier,
    "materials": materials,
}

MATERIALS_PATH.write_text(json.dumps(materials_doc, ensure_ascii=False, indent=2), encoding="utf-8")

# 按名称建立索引（抖音店优先于诺维塔用于重名的香格里拉/薰衣草，同时保留明确映射）
MAT_BY_ID = {m["material_id"]: m for m in materials}
NAME_TO_ID = {
    # 诺维塔
    "小苍兰": "MAT-NVT-01",
    "沉香": "MAT-NVT-03",
    "橙花": "MAT-NVT-04",
    "玫瑰": "MAT-NVT-05",
    "白桃": "MAT-NVT-06",
    "禅茶": "MAT-NVT-07",
    "檀香": "MAT-NVT-09",
    "古龙": "MAT-NVT-10",
    # 广州物源单方精油
    "柏木精油": "MAT-WY-01",
    "香草精油": "MAT-WY-02",
    "雪松精油": "MAT-WY-03",
    # 抖音店
    "白桃乌龙": "MAT-DY-01",
    "英梨小苍兰": "MAT-DY-02",
    "蓝风铃": "MAT-DY-03",
    "栀子花": "MAT-DY-04",
    "香格里拉": "MAT-DY-05",
    "威斯汀白茶": "MAT-DY-06",
    "全季禅茶": "MAT-DY-07",
    "丽思卡尔顿": "MAT-DY-08",
    "龙井绿茶": "MAT-DY-09",
    "酒店白茶": "MAT-DY-10",
    "邂逅": "MAT-DY-11",
    "乌木檀香": "MAT-DY-12",
    "银泉茉莉": "MAT-DY-13",
    "颐和金桂": "MAT-DY-14",
    "梅子煎茶": "MAT-DY-15",
    "可可小姐": "MAT-DY-16",
    "海盐鼠尾草": "MAT-DY-17",
    "薰衣草": "MAT-DY-18",
}

def allocate_drops(pcts: list[float], total_drops: int) -> list[int]:
    """最大余数法分配滴数，确保总和严格等于 total_drops（50 / 150 / 250）。"""
    exact = [p / 100.0 * total_drops for p in pcts]
    floors = [int(x) for x in exact]
    rem = total_drops - sum(floors)
    order = sorted(range(len(pcts)), key=lambda i: exact[i] - floors[i], reverse=True)
    for idx in order[:rem]:
        floors[idx] += 1
    assert sum(floors) == total_drops
    return floors

def allocate_weights(pcts: list[float], total_g: float) -> list[float]:
    """按 0.01g 精度分配克数，确保总和严格等于 total_g（1.50 / 4.50 / 7.50）。"""
    total_units = round(total_g * 100)
    exact = [p / 100.0 * total_units for p in pcts]
    floors = [int(x) for x in exact]
    rem = total_units - sum(floors)
    order = sorted(range(len(pcts)), key=lambda i: exact[i] - floors[i], reverse=True)
    for idx in order[:rem]:
        floors[idx] += 1
    weights = [round(u / 100.0, 2) for u in floors]
    assert round(sum(weights), 2) == round(total_g, 2)
    return weights

def build_formula_blocks(recipe: list[tuple[str, float]], preset_name: str):
    total_pct = round(sum(p for _, p in recipe), 4)
    assert abs(total_pct - 100.0) < 1e-6, f"{preset_name} pct sum={total_pct}"
    ing_list = []
    for idx, (mat_name, pct) in enumerate(recipe):
        mat_id = NAME_TO_ID[mat_name]
        mat = MAT_BY_ID[mat_id]
        role = "CORE" if idx == 0 else ("BRIDGE" if idx == 1 else "BASE_SUPPORT")
        ing_list.append({
            "material_id": mat_id,
            "name": mat["name"],
            "supplier": mat["supplier"],
            "material_type": mat["type"],
            "role": role,
            "percentage": float(pct),
        })

    pcts = [float(p) for _, p in recipe]
    batch_guides = {}
    for vol, conc_g, carr_g, drops_total in [
        ("10ml", 1.50, 8.50, 50),
        ("30ml", 4.50, 25.50, 150),
        ("50ml", 7.50, 42.50, 250),
    ]:
        ws = allocate_weights(pcts, conc_g)
        ds = allocate_drops(pcts, drops_total)
        batch_ings = []
        for item, w, d in zip(ing_list, ws, ds):
            batch_ings.append({
                "material_id": item["material_id"],
                "name": item["name"],
                "supplier": item["supplier"],
                "role": item["role"],
                "percentage": item["percentage"],
                "weight_g": w,
                "drops": d,
            })
        batch_guides[vol] = {
            "volume_ml": int(vol.replace("ml", "")),
            "total_weight_g": round(conc_g + carr_g, 2),
            "concentrate_weight_g": conc_g,
            "carrier_weight_g": carr_g,
            "total_drops": drops_total,
            "ingredients": batch_ings,
        }

    sop_steps = [
        "1. 准备洁净干燥的无火香薰玻璃瓶与精密电子秤（精度 0.01g），电子秤归零。",
        "2. 按对应规格（10ml/30ml/50ml）依次滴入/称取各支香精与单方精油（总占比 15%，按 0.03g/滴核对滴数）。",
        "3. 轻晃瓶身 15 秒，让复合香精与单方精油在底部先充分融合。",
        "4. 沿瓶壁缓缓加入 85% 比例的无火香薰挥发液（MMB/DPM），顺时针轻柔摇匀 30 秒至澄澈无分层。",
        "5. 贴上对应编号标签并静置陈化 12–24 小时；交付时配 3–5 根纤维扩香棒即可使用。",
    ]

    sealed_formula = {
        "total_percentage": 100.0,
        "ingredients": ing_list,
        "diffuser_system": {
            "carrier_id": "CARRIER-MMB",
            "carrier_name": "无火香薰挥发液（MMB/DPM）",
            "concentrate_ratio_pct": 15,
            "carrier_ratio_pct": 85,
            "grams_per_drop": 0.03,
        },
        "batch_guides": batch_guides,
        "sop_steps": sop_steps,
    }
    return ing_list, sealed_formula

# 2. 18 支真实配方定义（严格 100%）
RECIPES_18: dict[str, list[tuple[str, float]]] = {
    "PRESET-01": [("威斯汀白茶", 60), ("酒店白茶", 25), ("银泉茉莉", 15)],
    "PRESET-02": [("海盐鼠尾草", 70), ("橙花", 20), ("古龙", 10)],
    "PRESET-03": [("白桃乌龙", 75), ("白桃", 15), ("龙井绿茶", 10)],
    "PRESET-04": [("颐和金桂", 75), ("龙井绿茶", 15), ("橙花", 10)],
    "PRESET-05": [("雪松精油", 50), ("柏木精油", 35), ("龙井绿茶", 15)],
    "PRESET-06": [("蓝风铃", 50), ("英梨小苍兰", 30), ("橙花", 20)],
    "PRESET-07": [("香草精油", 40), ("乌木檀香", 40), ("雪松精油", 20)],
    "PRESET-08": [("玫瑰", 55), ("雪松精油", 30), ("可可小姐", 15)],
    "PRESET-09": [("乌木檀香", 45), ("檀香", 30), ("柏木精油", 25)],
    "PRESET-10": [("沉香", 40), ("雪松精油", 35), ("香草精油", 25)],
    "PRESET-11": [("柏木精油", 45), ("古龙", 35), ("薰衣草", 20)],
    "PRESET-12": [("沉香", 45), ("香草精油", 35), ("檀香", 20)],
    "PRESET-13": [("全季禅茶", 55), ("禅茶", 30), ("雪松精油", 15)],
    "PRESET-14": [("栀子花", 60), ("银泉茉莉", 25), ("橙花", 15)],
    "PRESET-15": [("梅子煎茶", 70), ("龙井绿茶", 20), ("柏木精油", 10)],
    "PRESET-16": [("香格里拉", 60), ("丽思卡尔顿", 25), ("雪松精油", 15)],
    "PRESET-17": [("薰衣草", 65), ("香草精油", 20), ("雪松精油", 15)],
    "PRESET-18": [("英梨小苍兰", 50), ("小苍兰", 25), ("邂逅", 25)],
}

DIMS = [
    "airiness", "brightness", "calmness", "coolness", "darkness", "density",
    "distance", "dryness", "earthiness", "floral", "freshness", "greenness",
    "intimacy", "opacity", "openness", "richness", "sharpness", "softness",
    "sweetness", "tension", "transparency", "warmth", "wetness", "woodiness",
]

def full_24d(overrides: dict[str, str]) -> dict[str, str]:
    vec = {d: "MEDIUM" for d in DIMS}
    vec.update(overrides)
    return vec

# 读取现有 12 支保留基础元信息
old_doc = json.loads(PRESETS_PATH.read_text(encoding="utf-8"))
presets = list(old_doc["presets"])

# 更新 PRESET-01 ~ PRESET-12
for p in presets:
    pid = p["preset_id"]
    ing_list, sealed = build_formula_blocks(RECIPES_18[pid], p["name"])
    p["ingredients"] = ing_list
    p["sealed_formula"] = sealed

# 新增 PRESET-13 ~ PRESET-18
NEW_PRESETS = [
    {
        "preset_id": "PRESET-13",
        "name": "空山禅茶",
        "tier": "value_pick",
        "rank": 13,
        "badge": "人气新香",
        "scent_family": "茶香调",
        "aura": "forest",
        "price_tiers": {"10ml": 9.9, "30ml": 19.9, "50ml": 29.9},
        "starting_price_text": "¥9.9 起",
        "sweetness_level": "LOW",
        "notes_pyramid": {
            "top": "青翠茶芽 · 微凉山雾",
            "heart": "全季禅茶 · 焙火乌龙",
            "base": "干爽雪松 · 静谧木韵",
        },
        "story": "全季大堂那种一进门就让人安静下来的禅茶底子，加了一点干爽雪松收尾，放宿舍或书房特别稳心。",
        "evidence_refs": [
            "高平静度与低甜度对应全季禅茶与微苦茶芽结构",
            "清透木质收尾适合独处阅读、复习与午后静心",
        ],
        "feeling_24d": full_24d({
            "calmness": "HIGH", "transparency": "HIGH", "woodiness": "HIGH",
            "dryness": "HIGH", "freshness": "HIGH", "openness": "HIGH",
            "sweetness": "LOW", "density": "LOW", "richness": "LOW", "tension": "LOW",
        }),
    },
    {
        "preset_id": "PRESET-14",
        "name": "夏夜栀子茉莉",
        "tier": "value_pick",
        "rank": 14,
        "badge": "人气新香",
        "scent_family": "花果调",
        "aura": "pink",
        "price_tiers": {"10ml": 9.9, "30ml": 19.9, "50ml": 29.9},
        "starting_price_text": "¥9.9 起",
        "sweetness_level": "MEDIUM",
        "notes_pyramid": {
            "top": "清润橙花 · 晚风露水",
            "heart": "含露栀子花 · 银泉茉莉",
            "base": "洁净白花尾韵 · 轻柔绿意",
        },
        "story": "夏夜路过花坛闻到的那种干净白花香，栀子带一点水灵绿意，茉莉和橙花托在后面，清甜不发腻。",
        "evidence_refs": [
            "花香与柔和度由栀子花与银泉茉莉呈现水灵白花层次",
            "橙花提亮避免白花调发闷发晕",
        ],
        "feeling_24d": full_24d({
            "floral": "HIGH", "freshness": "HIGH", "softness": "HIGH",
            "brightness": "HIGH", "intimacy": "HIGH", "sweetness": "MEDIUM",
            "darkness": "LOW", "sharpness": "LOW", "density": "LOW",
        }),
    },
    {
        "preset_id": "PRESET-15",
        "name": "青梅煮茶",
        "tier": "value_pick",
        "rank": 15,
        "badge": "人气新香",
        "scent_family": "茶香调",
        "aura": "mist",
        "price_tiers": {"10ml": 9.9, "30ml": 22.9, "50ml": 32.9},
        "starting_price_text": "¥9.9 起",
        "sweetness_level": "MEDIUM",
        "notes_pyramid": {
            "top": "脆青梅 · 鲜爽煎茶",
            "heart": "龙井绿茶 · 微酸果香",
            "base": "清雅柏木 · 干净茶尾",
        },
        "story": "酸甜爽口的青梅撞进热气腾腾的绿茶汤，后端有一点点柏木收口，闻着解腻提神，越闻越上头。",
        "evidence_refs": [
            "鲜活绿意与微酸果感来自梅子煎茶与龙井绿茶",
            "柏木轻收尾让茶果香更耐闻不甜腻",
        ],
        "feeling_24d": full_24d({
            "freshness": "HIGH", "greenness": "HIGH", "brightness": "HIGH",
            "transparency": "HIGH", "airiness": "HIGH", "sweetness": "MEDIUM",
            "darkness": "LOW", "density": "LOW", "richness": "LOW",
        }),
    },
    {
        "preset_id": "PRESET-16",
        "name": "云端酒店大堂",
        "tier": "luxury_reserve",
        "rank": 16,
        "badge": "高奢典藏",
        "scent_family": "木质调",
        "aura": "amber",
        "price_tiers": {"30ml": 68, "50ml礼盒": 108},
        "starting_price_text": "¥68 起",
        "sweetness_level": "LOW",
        "notes_pyramid": {
            "top": "清雅佛手柑 · 酒店白茶",
            "heart": "香格里拉典藏 · 丽思卡尔顿木香",
            "base": "干爽雪松 · 沉稳高定木质",
        },
        "story": "推开五星酒店旋转门迎面而来的高级感，香格里拉的温润加上丽思卡尔顿的冷冽木质，放客厅或卧室立刻显质感。",
        "evidence_refs": [
            "高开阔感与木质结构复刻五星级酒店大堂高级空间香",
            "雪松兜底让留香立体持久、沉稳大气",
        ],
        "feeling_24d": full_24d({
            "openness": "HIGH", "woodiness": "HIGH", "calmness": "HIGH",
            "richness": "HIGH", "warmth": "MEDIUM", "distance": "HIGH",
            "sweetness": "LOW", "sharpness": "LOW",
        }),
    },
    {
        "preset_id": "PRESET-17",
        "name": "深夜好眠薰衣草",
        "tier": "value_pick",
        "rank": 17,
        "badge": "人气新香",
        "scent_family": "木质调",
        "aura": "twilight",
        "price_tiers": {"10ml": 9.9, "30ml": 19.9, "50ml": 29.9},
        "starting_price_text": "¥9.9 起",
        "sweetness_level": "LOW",
        "notes_pyramid": {
            "top": "舒缓草本薰衣草 · 晚风",
            "heart": "柔润香草 · 轻木质",
            "base": "沉稳雪松 · 安心眠意",
        },
        "story": "不是刺鼻的廉价花露水薰衣草，加了天然香草和雪松把草本味揉软，晚上放床头特别容易把紧绷神经松下来。",
        "evidence_refs": [
            "高平静度与柔和度由薰衣草与香草精油舒缓搭配",
            "雪松木质托底营造安稳助眠的卧室氛围",
        ],
        "feeling_24d": full_24d({
            "calmness": "HIGH", "softness": "HIGH", "intimacy": "HIGH",
            "warmth": "MEDIUM", "woodiness": "MEDIUM", "sweetness": "LOW",
            "sharpness": "LOW", "tension": "LOW",
        }),
    },
    {
        "preset_id": "PRESET-18",
        "name": "轻甜小苍兰邂逅",
        "tier": "luxury_reserve",
        "rank": 18,
        "badge": "高奢典藏",
        "scent_family": "花果调",
        "aura": "pink",
        "price_tiers": {"30ml": 59, "50ml礼盒": 99},
        "starting_price_text": "¥59 起",
        "sweetness_level": "MEDIUM",
        "notes_pyramid": {
            "top": "清脆英国梨 · 初绽小苍兰",
            "heart": "温柔白花 · 柔粉花束",
            "base": "优雅邂逅尾韵 · 洁净广藿木香",
        },
        "story": "多汁清脆的梨子混着刚摘的小苍兰，后段带一点邂逅的温柔高级脂粉木香，女生宿舍和梳妆台闭眼入不踩雷。",
        "evidence_refs": [
            "明亮花果与轻甜层次由英梨小苍兰与小苍兰叠加",
            "邂逅尾韵提升整体留香质感与温柔氛围",
        ],
        "feeling_24d": full_24d({
            "floral": "HIGH", "brightness": "HIGH", "softness": "HIGH",
            "sweetness": "MEDIUM", "intimacy": "HIGH", "airiness": "HIGH",
            "darkness": "LOW", "sharpness": "LOW",
        }),
    },
]

for np in NEW_PRESETS:
    ing_list, sealed = build_formula_blocks(RECIPES_18[np["preset_id"]], np["name"])
    np["ingredients"] = ing_list
    np["sealed_formula"] = sealed
    presets.append(np)

assert len(presets) == 18

new_doc = {
    "schema_version": "PRESET_SCENTS_V2_REAL_INVENTORY",
    "count": len(presets),
    "materials_ref": "REAL_PURCHASED_MATERIALS.json",
    "presets": presets,
}

PRESETS_PATH.write_text(json.dumps(new_doc, ensure_ascii=False, indent=2), encoding="utf-8")

# 全面校验输出
print(f"OK: REAL_PURCHASED_MATERIALS.json ({len(materials)} bottles / {len(unique_scent_names)} unique scents)")
print(f"OK: PRESET_SCENTS_LIBRARY.json ({len(presets)} presets)")
for p in presets:
    sf = p["sealed_formula"]
    pct_sum = sum(i["percentage"] for i in sf["ingredients"])
    d10 = sum(i["drops"] for i in sf["batch_guides"]["10ml"]["ingredients"])
    d30 = sum(i["drops"] for i in sf["batch_guides"]["30ml"]["ingredients"])
    d50 = sum(i["drops"] for i in sf["batch_guides"]["50ml"]["ingredients"])
    w10 = round(sum(i["weight_g"] for i in sf["batch_guides"]["10ml"]["ingredients"]), 2)
    w30 = round(sum(i["weight_g"] for i in sf["batch_guides"]["30ml"]["ingredients"]), 2)
    w50 = round(sum(i["weight_g"] for i in sf["batch_guides"]["50ml"]["ingredients"]), 2)
    assert pct_sum == 100.0 and d10 == 50 and d30 == 150 and d50 == 250
    assert w10 == 1.50 and w30 == 4.50 and w50 == 7.50
    print(f"  {p['preset_id']} {p['name']} | sum={pct_sum}% | 10ml={w10}g/{d10}d | 30ml={w30}g/{d30}d | 50ml={w50}g/{d50}d")
