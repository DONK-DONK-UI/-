"""受约束 AI 现场创香引擎（基于 29 种真实采购原料的三层架构 + 相容白名单）。"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Callable, Mapping

KNOWLEDGE_DIR = Path(__file__).resolve().parent / "knowledge"
MATERIALS_PATH = KNOWLEDGE_DIR / "REAL_PURCHASED_MATERIALS.json"
BLEND_RULES_PATH = KNOWLEDGE_DIR / "REAL_MATERIAL_BLEND_RULES.json"

STANDARD_SOP_STEPS = [
    "01 器皿清洁与去皮：取洁净干燥烧杯置于 0.01g 精密电子秤上，按归零（Tare）键。",
    "02 称取主香底（CORE）：按当前规格下料单滴加/称取第 1 支主香底原料并核对克重。",
    "03 依次加入修饰调（BRIDGE）与定香微调（BASE_SUPPORT）：按比例由多到少滴加，核对累计精油总重。",
    "04 注入扩香基液：轻柔顺时针预混精油 20–30 秒后，缓缓倒入对应克重的无火香薰挥发液（占总量 85%），温和搅拌至澄澈。",
    "05 灌装静置熟化：注入洁净香薰瓶并旋紧内塞，贴上专属编号标签，避光静置 24–72 小时后插藤条使用。",
]


def load_real_materials_map() -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    data = json.loads(MATERIALS_PATH.read_text(encoding="utf-8"))
    mat_map = {str(m["material_id"]): m for m in (data.get("materials") or []) if m.get("material_id")}
    return mat_map, data


def load_blend_rules() -> dict[str, Any]:
    return json.loads(BLEND_RULES_PATH.read_text(encoding="utf-8"))


def _build_blend_system_prompt(rules: Mapping[str, Any], low_sweet: bool) -> str:
    fixatives = {f["material_id"]: f for f in (rules.get("fixatives") or [])}
    bases_lines = []
    for base in rules.get("primary_bases") or []:
        if low_sweet and str(base.get("sweetness_level", "")).upper() == "HIGH":
            continue
        compat_mods = ", ".join(base.get("compatible_modifiers") or [])
        compat_fixs = [
            fid for fid in (base.get("compatible_fixatives") or [])
            if not (low_sweet and str((fixatives.get(fid) or {}).get("sweetness_level", "")).upper() == "HIGH")
        ]
        bases_lines.append(
            f"- {base['material_id']} {base['name']}（{base['scent_family']}，{base['character']}）"
            f" | 允许修饰调: [{compat_mods}] | 允许定香: [{', '.join(compat_fixs)}]"
        )

    fix_lines = []
    for f in rules.get("fixatives") or []:
        if low_sweet and str(f.get("sweetness_level", "")).upper() == "HIGH":
            continue
        fix_lines.append(f"- {f['material_id']} {f['name']}：{f['character']}")

    sweet_rule = (
        "\n【忌口红线】顾客明确要求低甜/不甜，严禁选择高甜主香底或香草精油！"
        if low_sweet else ""
    )

    return f"""你是「阳光调香师」专业无火香薰配方师。请根据顾客的原始描述与 24D 感觉向量，从真实库存中现场创作一支 3 层配比无火香薰配方。

【严格选料与比例规则】
1. primary_base_id（主香底，占 55~70 整数）：必须从下方【主香底清单】精确选 1 个 material_id。
2. modifier_id（修饰调，占 15~30 整数）：必须从所选主香底对应的「允许修饰调」白名单中精确选 1 个 material_id，且不得与主香底相同。
3. fixative_id（定香微调，占 10~20 整数）：必须从所选主香底对应的「允许定香」白名单中精确选 1 个 material_id，且不得与前两项相同。
4. 三项百分比 primary_pct + modifier_pct + fixative_pct 必须严格等于 100（整数）。{sweet_rule}

【主香底清单与相容白名单】
{chr(10).join(bases_lines)}

【定香微调清单】
{chr(10).join(fix_lines)}

【作品命名与文案规则】
- custom_name：2~6 字自然有画面感的中文香名（如「雨夜听松」「青柑晒茶」「雪落白檀」），不要英文、不要「XX之梦」鸡汤名。
- scent_family：从「茶香调」「柑橘水生」「花果调」「木质调」「琥珀焚香」选 1 个。
- notes_pyramid：包含 top / heart / base 三个简短中文香调词组，必须真实呼应你选的 3 支原料气味。
- story：45~75 字真人手记，只写 2 句话：第 1 句点出日常环境或状态体感，第 2 句说明这支室内无火香薰摆在屋里实际闻起来的感受。禁止「看你写/你提到/仿佛/宛如/治愈/不抢戏/空气是透亮的/贴着皮肤」等套话。

只输出一个合法 JSON 对象，不要 markdown 代码块，键名如下：
{{
  "primary_base_id": "MAT-...",
  "primary_pct": 60,
  "modifier_id": "MAT-...",
  "modifier_pct": 25,
  "fixative_id": "MAT-...",
  "fixative_pct": 15,
  "custom_name": "作品名",
  "scent_family": "茶香调",
  "notes_pyramid": {{ "top": "...", "heart": "...", "base": "..." }},
  "story": "..."
}}"""


def normalize_three_percentages(p1_raw: Any, p2_raw: Any, p3_raw: Any) -> tuple[int, int, int]:
    """确定性归一化三层百分比为整数，严格满足区间约束且和为 100。"""
    def _to_float(v: Any, default: float) -> float:
        try:
            f = float(v)
            return f if f > 0 else default
        except (TypeError, ValueError):
            return default

    f1 = min(70.0, max(55.0, _to_float(p1_raw, 60.0)))
    f2 = min(30.0, max(15.0, _to_float(p2_raw, 25.0)))
    f3 = min(20.0, max(10.0, _to_float(p3_raw, 15.0)))
    total = f1 + f2 + f3

    p1 = round((f1 / total) * 100)
    p2 = round((f2 / total) * 100)
    p3 = 100 - p1 - p2

    # 钳位保证每一层都在物理安全区间内
    if p1 < 55:
        diff = 55 - p1
        p1 = 55
        take2 = min(diff, max(0, p2 - 15))
        p2 -= take2
        p3 -= (diff - take2)
    elif p1 > 70:
        diff = p1 - 70
        p1 = 70
        give2 = min(diff, max(0, 30 - p2))
        p2 += give2
        p3 += (diff - give2)

    if p2 < 15:
        diff = 15 - p2
        p2 = 15
        p1 -= diff
    elif p2 > 30:
        diff = p2 - 30
        p2 = 30
        p1 += diff

    if p3 < 10:
        diff = 10 - p3
        p3 = 10
        take1 = min(diff, max(0, p1 - 55))
        p1 -= take1
        p2 -= (diff - take1)
    elif p3 > 20:
        diff = p3 - 20
        p3 = 20
        give1 = min(diff, max(0, 70 - p1))
        p1 += give1
        p2 += (diff - give1)

    p1 = int(p1)
    p2 = int(p2)
    p3 = 100 - p1 - p2
    if p1 + p2 + p3 != 100 or not (55 <= p1 <= 70 and 15 <= p2 <= 30 and 10 <= p3 <= 20):
        return 60, 25, 15
    return p1, p2, p3


def compute_batch_guides(
    ingredients: list[dict[str, Any]],
    diffuser_system: Mapping[str, Any],
) -> dict[str, dict[str, Any]]:
    """确定性计算 10ml / 30ml / 50ml 无火香薰克重与滴数（最大余数法保证总和精准对齐）。"""
    conc_ratio = float(diffuser_system.get("concentrate_ratio_pct", 15)) / 100.0
    carrier_ratio = float(diffuser_system.get("carrier_ratio_pct", 85)) / 100.0
    grams_per_drop = float(diffuser_system.get("grams_per_drop", 0.03))

    guides: dict[str, dict[str, Any]] = {}
    for vol in (10, 30, 50):
        total_g = round(float(vol), 2)
        conc_g = round(total_g * conc_ratio, 2)
        carrier_g = round(total_g * carrier_ratio, 2)
        total_drops = round(conc_g / grams_per_drop)

        exact_weights = [conc_g * (float(ing["percentage"]) / 100.0) for ing in ingredients]
        raw_weights = [round(w, 2) for w in exact_weights]
        w_diff = round(conc_g - sum(raw_weights), 2)
        if raw_weights and w_diff != 0:
            raw_weights[0] = round(raw_weights[0] + w_diff, 2)

        exact_drops = [w / grams_per_drop for w in exact_weights]
        floor_drops = [max(1, int(d)) for d in exact_drops]
        drop_diff = total_drops - sum(floor_drops)
        if drop_diff > 0:
            order = sorted(range(len(ingredients)), key=lambda i: exact_drops[i] - floor_drops[i], reverse=True)
            for idx in order[:drop_diff]:
                floor_drops[idx] += 1
        elif drop_diff < 0:
            order = sorted(range(len(ingredients)), key=lambda i: floor_drops[i], reverse=True)
            for i in range(abs(drop_diff)):
                idx = order[i % len(order)]
                if floor_drops[idx] > 1:
                    floor_drops[idx] -= 1

        items = []
        for idx, ing in enumerate(ingredients):
            items.append({
                "material_id": ing["material_id"],
                "name": ing["name"],
                "supplier": ing.get("supplier", ""),
                "role": ing["role"],
                "percentage": float(ing["percentage"]),
                "weight_g": raw_weights[idx],
                "drops": floor_drops[idx],
            })

        guides[f"{vol}ml"] = {
            "volume_ml": vol,
            "total_weight_g": total_g,
            "concentrate_weight_g": conc_g,
            "carrier_weight_g": carrier_g,
            "total_drops": sum(x["drops"] for x in items),
            "ingredients": items,
        }
    return guides


def _extract_json_obj(raw: str) -> dict[str, Any]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start:end + 1]
    obj = json.loads(cleaned)
    if not isinstance(obj, dict):
        raise ValueError("AI_BLEND_NOT_OBJECT")
    return obj


def generate_and_validate_ai_blend(
    feeling: Mapping[str, str],
    text: str,
    call_llm: Callable[[str, str], str],
) -> dict[str, Any]:
    """调用大模型现场创香并执行 Python 确定性白名单与配比硬校验。"""
    mat_map, _ = load_real_materials_map()
    rules = load_blend_rules()
    low_sweet = (
        str(feeling.get("sweetness", "UNKNOWN")).upper() == "LOW"
        or any(k in text for k in ("不要甜", "不甜", "低甜", "别太甜", "无甜"))
    )

    system_prompt = _build_blend_system_prompt(rules, low_sweet)
    high_dims = [k for k, v in feeling.items() if str(v).upper() == "HIGH"]
    low_dims = [k for k, v in feeling.items() if str(v).upper() == "LOW"]
    user_prompt = (
        f"顾客原始描述：{text or '（纯图像输入，请依据下方 24D 感觉坐标创作）'}\n"
        f"24D 偏高维度：{', '.join(high_dims) or '均衡'}\n"
        f"24D 偏低维度：{', '.join(low_dims) or '无'}\n"
        f"低甜硬约束：{'是（严禁高甜原料）' if low_sweet else '否'}\n"
        "请严格按照规则返回 JSON。"
    )

    raw_reply = call_llm(user_prompt, system_prompt)
    parsed = _extract_json_obj(raw_reply)

    primary_id = str(parsed.get("primary_base_id") or "").strip()
    modifier_id = str(parsed.get("modifier_id") or "").strip()
    fixative_id = str(parsed.get("fixative_id") or "").strip()

    base_map = {str(b["material_id"]): b for b in (rules.get("primary_bases") or [])}
    fix_map = {str(f["material_id"]): f for f in (rules.get("fixatives") or [])}

    if primary_id not in base_map or primary_id not in mat_map:
        raise ValueError(f"INVALID_PRIMARY_BASE:{primary_id}")
    base_rule = base_map[primary_id]
    if low_sweet and str(base_rule.get("sweetness_level", "")).upper() == "HIGH":
        raise ValueError(f"LOW_SWEET_VIOLATION_PRIMARY:{primary_id}")

    if modifier_id not in mat_map or modifier_id == primary_id:
        raise ValueError(f"INVALID_MODIFIER:{modifier_id}")
    if modifier_id not in (base_rule.get("compatible_modifiers") or []):
        raise ValueError(f"INCOMPATIBLE_MODIFIER:{primary_id}+{modifier_id}")

    if fixative_id not in fix_map or fixative_id not in mat_map:
        raise ValueError(f"INVALID_FIXATIVE:{fixative_id}")
    if fixative_id in (primary_id, modifier_id):
        raise ValueError(f"DUPLICATE_FIXATIVE:{fixative_id}")
    if fixative_id not in (base_rule.get("compatible_fixatives") or []):
        raise ValueError(f"INCOMPATIBLE_FIXATIVE:{primary_id}+{fixative_id}")
    if low_sweet and str(fix_map[fixative_id].get("sweetness_level", "")).upper() == "HIGH":
        raise ValueError(f"LOW_SWEET_VIOLATION_FIXATIVE:{fixative_id}")

    p1, p2, p3 = normalize_three_percentages(
        parsed.get("primary_pct"),
        parsed.get("modifier_pct"),
        parsed.get("fixative_pct"),
    )

    m1, m2, m3 = mat_map[primary_id], mat_map[modifier_id], mat_map[fixative_id]
    ingredients = [
        {
            "material_id": primary_id,
            "name": m1["name"],
            "supplier": m1.get("supplier", ""),
            "material_type": m1.get("type", "compound_oil"),
            "role": "CORE",
            "percentage": float(p1),
        },
        {
            "material_id": modifier_id,
            "name": m2["name"],
            "supplier": m2.get("supplier", ""),
            "material_type": m2.get("type", "compound_oil"),
            "role": "BRIDGE",
            "percentage": float(p2),
        },
        {
            "material_id": fixative_id,
            "name": m3["name"],
            "supplier": m3.get("supplier", ""),
            "material_type": m3.get("type", "essential_oil"),
            "role": "BASE_SUPPORT",
            "percentage": float(p3),
        },
    ]

    diffuser_system = rules.get("diffuser_system") or {}
    batch_guides = compute_batch_guides(ingredients, diffuser_system)

    custom_name = str(parsed.get("custom_name") or "").strip()[:12] or f"{m1['name'][:2]}·{m2['name'][:2]}"
    scent_family = str(parsed.get("scent_family") or base_rule.get("scent_family") or "木质调").strip()
    notes_raw = parsed.get("notes_pyramid") if isinstance(parsed.get("notes_pyramid"), dict) else {}
    notes_pyramid = {
        "top": str(notes_raw.get("top") or m2["name"]).strip(),
        "heart": str(notes_raw.get("heart") or m1["name"]).strip(),
        "base": str(notes_raw.get("base") or m3["name"]).strip(),
    }
    story = str(parsed.get("story") or "").strip()

    return {
        "custom_name": custom_name,
        "scent_family": scent_family,
        "aura": base_rule.get("aura", "jade"),
        "notes_pyramid": notes_pyramid,
        "story": story,
        "ingredients": ingredients,
        "diffuser_system": diffuser_system,
        "batch_guides": batch_guides,
        "sop_steps": STANDARD_SOP_STEPS,
        "low_sweet_filtered": low_sweet,
    }
