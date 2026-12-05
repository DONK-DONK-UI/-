"""架构层 / Architecture Layer.

把「感觉目标 + 候选原料匹配结果」转成 `FORMULA_ARCHITECTURE_PLAN_V1.0.1`，
喂给配比求解器。

职责边界
--------
* 配比求解器只算 HOW MUCH（比例），不选料、不定角色。
* 本层负责 WHAT（选哪些料）和 WHY（为什么这么选、什么角色）。
* 本层不做剂量数值，不下安全结论，不做供应商实物确认。

数据来源
--------
所有判断依据都来自林缘 473 感觉画像里已有的字段：
    feeling_24d                   24 维感觉向量（选料用）
    perfumery_roles_research      研究级香精角色（定角色用）
    temporal_position_research    时间位置（定角色用）
    strength / diffusion / persistence_research   强度特征（定角色用）
    archetypes                    香型原型（显示与互补用）
字段为 UNKNOWN 时不猜测，降级为默认值并记录 basis。
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

# 生成器认得的受控词表（见 formula_generator/engine.py）
VALID_STRUCTURAL_ROLES = (
    "CORE", "SUPPORT", "BRIDGE", "MODIFIER", "TRACE_EFFECT", "BASE_SUPPORT",
)
VALID_PARTICIPATION = ("DOMINANT", "PRIMARY", "SECONDARY", "MODIFIER", "TRACE")

ARCHITECTURE_VERSION = "1.0.1"
LAYER_VERSION = "1.0.0"

# 感觉 band → 求解器相对权重因子（沿用 orchestrator._band_objectives 的定义）
BAND_FACTORS = {"LOW": 0.75, "MEDIUM": 1.00, "HIGH": 1.25}

# 强度词表归一
STRENGTH_RANK = {
    "VERY_STRONG": 4, "STRONG": 3, "MEDIUM": 2, "LOW": 1, "WEAK": 1, "UNKNOWN": 0,
}
STRENGTH_SCORE = {
    "VERY_STRONG": 1.0, "STRONG": 0.85, "MEDIUM": 0.5, "LOW": 0.2, "WEAK": 0.2,
    "UNKNOWN": 0.5,   # 未知取中性，不惩罚也不奖励
}


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _stable(prefix: str, payload: Any) -> str:
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, default=str)
    return f"{prefix}{hashlib.sha256(raw.encode()).hexdigest()[:20].upper()}"


def _up(value: Any) -> str:
    return str(value or "").strip().upper()


# --------------------------------------------------------------------------
# Step 1  候选准备
# --------------------------------------------------------------------------
def prepare_candidates(
    matches: Sequence[Mapping[str, Any]],
    profiles: Mapping[str, Mapping[str, Any]],
) -> list[dict[str, Any]]:
    """把 match() 结果和完整画像合并成统一的候选结构。

    不丢弃任何候选 —— 过滤由后续的选择步骤决定，以便记录被排除的原因。
    """
    out: list[dict[str, Any]] = []
    for m in matches:
        mid = m.get("supplier_material_id")
        if not mid:
            continue
        prof = profiles.get(mid) or {}
        ci = prof.get("canonical_identity") or {}
        canonical = ci.get("name") if isinstance(ci, dict) else None
        if not canonical or _up(canonical) == "UNKNOWN":
            canonical = None

        synthetic = prof.get("product_type") == "SYNTHETIC_DEMO"
        display = prof["supplier_catalog_name"] if synthetic else canonical or _display_from_catalog(prof, mid)
        source_ref = f"DEMO_FIXTURE:{mid}" if synthetic else f"LIN_YUAN_CATALOG:{mid}"
        details = list(m.get('dimension_assessment') or [])
        excluded = {d['dimension'] for d in details if d.get('used_for_feeling') is False}

        out.append({
            "supplier_material_id": mid,
            "material_name": display,
            "canonical_name": canonical,
            "catalog_name_raw": prof.get("supplier_catalog_name"),
            "retrieval_score": float(m.get("retrieval_score") or 0.0),
            "matched_dimensions": [d for d in m.get("matched_dimensions") or [] if d not in excluded],
            "conflicting_dimensions": [d for d in m.get("conflicting_dimensions") or [] if d not in excluded],
            "unknown_dimensions": list(m.get("unknown_dimensions") or []),
            "dimension_assessment": details,
            "selection_eligible": m.get('selection_eligible', True),
            "research_evidence_tier": m.get("research_evidence_tier"),
            "research_evidence_weight": m.get("research_evidence_weight"),
            "product_type": prof.get("product_type"),
            # 角色判定依据
            "perfumery_roles_research": list(prof.get("perfumery_roles_research") or []),
            "temporal_position_research": prof.get("temporal_position_research"),
            "strength_research": prof.get("strength_research"),
            "diffusion_research": prof.get("diffusion_research"),
            "persistence_research": prof.get("persistence_research"),
            "archetypes": list(prof.get("archetypes") or []),
            "odor_facets": list(prof.get("odor_facets") or []),
            "evidence_refs": [source_ref],
        })
    return out


def _display_from_catalog(prof: Mapping[str, Any], mid: str) -> str:
    """包内中文名有 OCR 损坏，退回到英文片段，再退回到 SKU 号。

    只用于显示，不参与任何判断。
    """
    raw = str(prof.get("supplier_catalog_name") or "")
    import re as _re
    cands = _re.findall(r"\b([A-Z][A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){0,3})\b", raw)
    stop = {"The", "And", "For", "Pure", "Dew", "REF"}
    best = ""
    for c in cands:
        kept = " ".join(w for w in c.split() if w not in stop)
        if len(kept) > len(best):
            best = kept
    if best:
        return f"{best} ({mid})"
    return mid


# --------------------------------------------------------------------------
# Step 2  选料：边际覆盖贪心
# --------------------------------------------------------------------------
def select_materials(
    candidates: Sequence[Mapping[str, Any]],
    targets: Mapping[str, str],
    *,
    min_count: int = 4,
    max_count: int = 10,
    structure_fill: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """两阶段选料。

    阶段一 —— 边际覆盖贪心
        每轮选能覆盖最多**尚未覆盖**目标维度的候选；并列时按检索分、
        再按 SKU 号排序，保证结果确定可复现。

    阶段二 —— 结构补全
        覆盖达标不等于配方完整。只有 4 个原料、且集中在同一批维度时，
        配方缺顶香/体香/底香的层次，求解器会把全部重量压给 CORE。
        因此按时间位置补足层次（TOP / HEART / BASE），直到目标数量。

    两阶段都不会因为分数并列就随机取前 N 个 —— 排序键始终确定。
    """
    wanted_dims = {d for d, band in targets.items() if _up(band) in BAND_FACTORS}
    covered: set[str] = set()
    selected: list[dict[str, Any]] = []
    remaining = [dict(c) for c in candidates if c.get('selection_eligible', True)]

    # ---------------- 阶段一：覆盖贪心 ----------------
    while remaining and len(selected) < max_count:
        best_key = None
        best_gain: list[str] = []
        best = None
        for c in remaining:
            gain = sorted(set(c["matched_dimensions"]) & (wanted_dims - covered))
            conflicts = len(set(c["conflicting_dimensions"]) & wanted_dims)
            key = (len(gain), -conflicts, c["retrieval_score"],
                   STRENGTH_RANK.get(_up(c.get("strength_research")), 0),
                   c["supplier_material_id"])
            if best_key is None or key > best_key:
                best_key, best_gain, best = key, gain, c
        if best is None:
            break
        if not best_gain and len(selected) >= min_count:
            break
        chosen = dict(best)
        chosen["_coverage_gain"] = best_gain
        chosen["_covered_dimensions"] = sorted(set(chosen["matched_dimensions"]) & wanted_dims)
        chosen["_selection_phase"] = "COVERAGE"
        selected.append(chosen)
        covered.update(best_gain)
        remaining = [c for c in remaining
                     if c["supplier_material_id"] != chosen["supplier_material_id"]]

    phase1_count = len(selected)

    # ---------------- 阶段二：结构补全 ----------------
    if structure_fill and len(selected) < max_count:
        have = {c["supplier_material_id"] for c in selected}
        selected = _fill_structure(selected, remaining, targets, covered,
                                   have, max_count)

    diagnostics = {
        "target_dimensions": sorted(wanted_dims),
        "covered_dimensions": sorted(covered),
        "uncovered_dimensions": sorted(wanted_dims - covered),
        "target_count": len(wanted_dims),
        "covered_count": len(covered),
        "coverage_ratio": round(len(covered) / max(1, len(wanted_dims)), 6),
        "pool_size": len(candidates),
        "selected_count": len(selected),
        "pending_review_dimensions": sorted({entry['dimension'] for c in candidates
            for entry in c.get('dimension_assessment') or [] if entry.get('used_for_feeling') is False}),
        "coverage_phase_count": phase1_count,
        "structure_fill_count": len(selected) - phase1_count,
        "stopping_rule": (
            "MAX_COUNT_REACHED" if len(selected) >= max_count else
            "POOL_EXHAUSTED" if not remaining else "NO_FURTHER_COVERAGE"
        ),
    }
    return selected, diagnostics


# 时间位置 -> 配方层次
_LAYER_OF_POSITION = {
    "TOP": "TOP", "TOP_HEART": "TOP", "HEART": "HEART",
    "HEART_BASE": "BASE", "BASE": "BASE",
}


def _fill_structure(
    selected: list[dict[str, Any]],
    remaining: list[dict[str, Any]],
    targets: Mapping[str, str],
    covered: set[str],
    have: set[str],
    max_count: int,
) -> list[dict[str, Any]]:
    """按时间位置补足配方层次，让求解器有足够的系统可分配。"""
    wanted_dims = {d for d, band in targets.items() if _up(band) in BAND_FACTORS}

    def layer_of(c: Mapping[str, Any]) -> str:
        return _LAYER_OF_POSITION.get(_up(c.get("temporal_position_research")), "UNKNOWN")

    pool = [c for c in remaining if c["supplier_material_id"] not in have]

    # 每轮补一个缺口最大的层次
    while len(selected) < max_count and pool:
        present = {layer_of(c) for c in selected}
        missing = [L for L in ("TOP", "HEART", "BASE") if L not in present]

        def fill_key(c: Mapping[str, Any]) -> tuple:
            L = layer_of(c)
            in_missing = 1 if L in missing else 0
            gain = len(set(c["matched_dimensions"]) & (wanted_dims - covered))
            # 只覆盖 1 维、且没有任何命中的，放最后
            if not gain and L == "UNKNOWN":
                in_missing = -1
            return (in_missing, gain, c["retrieval_score"],
                    c["supplier_material_id"])

        best = max(pool, key=fill_key)
        if fill_key(best)[0] < 0:
            break
        chosen = dict(best)
        gain = sorted(set(chosen["matched_dimensions"]) & (wanted_dims - covered))
        chosen["_coverage_gain"] = gain
        chosen["_covered_dimensions"] = sorted(set(chosen["matched_dimensions"]) & wanted_dims)
        chosen["_selection_phase"] = "STRUCTURE_FILL"
        chosen["_filled_layer"] = layer_of(chosen)
        selected.append(chosen)
        covered.update(gain)
        pool = [c for c in pool
                if c["supplier_material_id"] != chosen["supplier_material_id"]]
    return selected


# --------------------------------------------------------------------------
# Step 3  结构角色
# --------------------------------------------------------------------------
def assign_structural_role(
    candidate: Mapping[str, Any],
    *,
    is_core: bool,
    covered_count: int,
) -> tuple[str, str]:
    """返回 (role, basis)。basis 说明这个判定依据什么，便于追溯。

    UNKNOWN 一律降级，不猜测。
    """
    roles = [_up(r) for r in candidate.get("perfumery_roles_research") or []]
    joined = " ".join(roles)
    pos = _up(candidate.get("temporal_position_research"))
    persistence = _up(candidate.get("persistence_research"))

    if is_core:
        return "CORE", "HIGHEST_COVERAGE_AND_STRENGTH"

    # 角色名里带明确信号
    if "BRIDGE" in joined:
        return "BRIDGE", f"ROLE_NAME:{_first_match(roles, 'BRIDGE')}"
    if "TRACE" in joined:
        return "TRACE_EFFECT", f"ROLE_NAME:{_first_match(roles, 'TRACE')}"

    # 时间位置
    if pos == "BASE":
        return "BASE_SUPPORT", "TEMPORAL_POSITION:BASE"
    if pos == "HEART_BASE":
        if persistence in ("HIGH", "VERY_HIGH"):
            return "BASE_SUPPORT", "TEMPORAL_POSITION:HEART_BASE+PERSISTENCE"
        return "SUPPORT", "TEMPORAL_POSITION:HEART_BASE"
    if pos in ("TOP", "HEART", "TOP_HEART"):
        # 覆盖很窄的高频原料更像修饰剂
        if covered_count <= 1:
            return "MODIFIER", f"TEMPORAL_POSITION:{pos}+NARROW_COVERAGE"
        return "SUPPORT", f"TEMPORAL_POSITION:{pos}"

    # 位置未知：只用覆盖度，不猜位置
    if covered_count <= 1:
        return "MODIFIER", "UNKNOWN_POSITION+NARROW_COVERAGE"
    return "SUPPORT", "DEFAULT_UNKNOWN_POSITION"


def _first_match(items: Iterable[str], needle: str) -> str:
    for x in items:
        if needle in x:
            return x
    return needle


# --------------------------------------------------------------------------
# Step 4  参与度
# --------------------------------------------------------------------------
def assign_participation(role: str, covered_count: int) -> tuple[str, str]:
    if role == "CORE":
        return "DOMINANT", "ROLE_CORE"
    if role == "TRACE_EFFECT":
        return "TRACE", "ROLE_TRACE_EFFECT"
    if role in ("BASE_SUPPORT", "BRIDGE", "MODIFIER"):
        return "MODIFIER", f"ROLE_{role}"
    # SUPPORT
    if covered_count >= 3:
        return "PRIMARY", f"SUPPORT_WITH_{covered_count}_DIMENSIONS"
    if covered_count >= 1:
        return "SECONDARY", f"SUPPORT_WITH_{covered_count}_DIMENSIONS"
    return "TRACE", "SUPPORT_WITHOUT_COVERAGE"


# --------------------------------------------------------------------------
# Step 5  功能角色（只影响展示，不影响求解权重）
# --------------------------------------------------------------------------
def assign_functional_role(candidate: Mapping[str, Any], structural: str) -> str:
    if structural == "BRIDGE":
        return "BRIDGE"
    if structural == "BASE_SUPPORT":
        return "FIXATION"
    if structural == "TRACE_EFFECT":
        return "TEXTURE"
    arch = {_up(a) for a in candidate.get("archetypes") or []}
    diffusion = _up(candidate.get("diffusion_research"))
    if diffusion in ("HIGH", "VERY_HIGH", "DIFFUSIVE"):
        return "DIFFUSION"
    if arch & {"CITRUS", "HERBAL", "GREEN", "AQUATIC"}:
        return "LIFT"
    if arch & {"FLORAL", "WOODY_DRY", "WOODY"}:
        return "BODY"
    if arch & {"SPICE_WARM", "GOURMAND", "FRUITY"}:
        return "ACCENT"
    if structural == "CORE":
        return "BODY"
    return "ACCENT"


# --------------------------------------------------------------------------
# 主入口
# --------------------------------------------------------------------------
def build_architecture(
    feeling_targets: Mapping[str, str],
    matches: Sequence[Mapping[str, Any]],
    profiles: Mapping[str, Mapping[str, Any]],
    *,
    design_intent: str = "",
    min_count: int = 4,
    max_count: int = 10,
    mode: str = "RESEARCH",
    dimension_evidence: Sequence[Mapping[str, Any]] = (),
) -> dict[str, Any]:
    """产出 FORMULA_ARCHITECTURE_PLAN_V1.0.1。"""
    candidates = prepare_candidates(matches, profiles)
    selected, diagnostics = select_materials(
        candidates, feeling_targets, min_count=min_count, max_count=max_count)

    if not selected:
        return {
            "architecture_status": "BLOCKED_NO_CANDIDATES",
            "errors": ["NO_SELECTED_MATERIALS"],
            "selection_diagnostics": diagnostics,
            "target_dimension_coverage": {k: diagnostics[k] for k in ('target_count','covered_count','coverage_ratio','uncovered_dimensions')},
            "architecture_risks": _risks(diagnostics, (), dimension_evidence, candidates),
            "candidate_assessment": candidates,
            "selected_materials": [],
            "boundary": _boundary(),
        }

    # 选 CORE：覆盖最广 + 强度最高 + 检索分最高
    def core_key(c: Mapping[str, Any]) -> tuple:
        return (
            len(c.get("_covered_dimensions") or []),
            STRENGTH_RANK.get(_up(c.get("strength_research")), 0),
            float(c.get("retrieval_score") or 0),
            c["supplier_material_id"],
        )

    ranked = sorted(selected, key=core_key, reverse=True)
    # CORE_ACCORD 是求解器的一个「系统」。若只放一个原料，该系统会把
    # 全部重量压给这一个原料（实测可达 82%），配方失去层次。
    # 官方 fixture 的做法是把主香群的多个成员放进同一系统，
    # 因此这里取前 N 个覆盖最广的原料作为 CORE 群，而不是只取一个。
    core_group_size = min(max(2, len(selected) // 3), 3, len(selected))
    core_ids = {c["supplier_material_id"] for c in ranked[:core_group_size]}
    # 群内第一个承担 DOMINANT，其余为 PRIMARY —— 主香群内部再分主次
    core_lead = ranked[0]["supplier_material_id"]

    materials: list[dict[str, Any]] = []
    for c in selected:
        covered_count = len(c.get("_covered_dimensions") or [])
        is_core = c["supplier_material_id"] in core_ids
        role, role_basis = assign_structural_role(
            c, is_core=is_core, covered_count=covered_count)
        if is_core:
            # 主香群内部：领头的 DOMINANT，其余 PRIMARY
            if c["supplier_material_id"] == core_lead:
                part, part_basis = "DOMINANT", "CORE_GROUP_LEAD"
            else:
                part, part_basis = "PRIMARY", "CORE_GROUP_MEMBER"
        else:
            part, part_basis = assign_participation(role, covered_count)
        func = assign_functional_role(c, role)

        materials.append({
            "knowledge_material_id": c["supplier_material_id"],
            "canonical_material_id": None,
            "material_name": c["material_name"],
            "selection_status": "SELECTED",
            "reason_code": "MARGINAL_FEELING_COVERAGE",
            "reasoning": (
                f"新增覆盖 {covered_count} 个目标维度；"
                f"检索分 {c['retrieval_score']:.4f}；"
                f"证据等级 {c.get('research_evidence_tier')}"
            ),
            "formula_structural_role": role,
            "formula_functional_role": func,
            "formula_participation_level": part,
            "supports_dimensions": c.get("_covered_dimensions") or [],
            "matched_dimensions": c.get("matched_dimensions") or [],
            "conflicts_dimensions": c.get("conflicting_dimensions") or [],
            "unknown_dimensions": c.get("unknown_dimensions") or [],
            "dimension_assessment": c.get("dimension_assessment") or [],
            "knowledge_evidence_refs": c.get("evidence_refs") or [],
            "knowledge_readiness": "PARTIAL",
            "evidence_strength": c.get("research_evidence_weight"),
            "archetypes": c.get("archetypes") or [],
            "odor_facets": c.get("odor_facets") or [],
            "identity_status": "KNOWLEDGE_ONLY",
            "source_production_eligible": False,
            "production_eligible": False,
            "role_decision_provenance": {
                "type": "GENERATIVE_HYPOTHESIS",
                "evidence_status": "NOT_EVIDENCE_BACKED",
                "basis": role_basis,
                "participation_basis": part_basis,
                "note": "角色与参与度是设计判断，不是文献事实；求解器据此取初值，最终比例由求解器决定。",
            },
            "provenance": {
                "type": "ARCHITECTURE_DECISION",
                "layer_version": LAYER_VERSION,
                "source": c["evidence_refs"][0],
            },
        })

    # 系统槽位：让生成器据此算 membership prior。
    # 原料可同时属于多个系统（官方 fixture 中 SYN:A/B 同时属于
    # core_accord 与 body_system），membership 越多 prior 越高。
    def members(roles: set[str]) -> list[str]:
        return [m["knowledge_material_id"] for m in materials
                if m["formula_structural_role"] in roles]

    core_member_ids = [m["knowledge_material_id"] for m in materials
                       if m["formula_structural_role"] == "CORE"]
    support_ids = members({"SUPPORT"})

    core_accord = {"members": core_member_ids, "semantics": "PRIMARY_FEELING_COVERAGE"}
    # body_system 与主香群重叠：让主香同时计入体香系统，
    # 避免 CORE_ACCORD 独占全部重量。
    body_ids = sorted(set(core_member_ids) | set(support_ids))
    base_support = {"members": members({"BASE_SUPPORT"})}
    bridge_system = {"members": members({"BRIDGE"})}
    trace_effects = {"members": members({"TRACE_EFFECT"})}
    lift_system = {"members": [m["knowledge_material_id"] for m in materials
                               if m["formula_functional_role"] == "LIFT"]}
    diffusion_system = {"members": [m["knowledge_material_id"] for m in materials
                                    if m["formula_functional_role"] == "DIFFUSION"]}

    objectives = build_band_objectives(materials, feeling_targets)

    arch = {
        "architecture_id": _stable("FAP-", {
            "targets": dict(feeling_targets),
            "selected": [m["knowledge_material_id"] for m in materials],
            "version": ARCHITECTURE_VERSION,
        }),
        "architecture_version": ARCHITECTURE_VERSION,
        "schema_version": ARCHITECTURE_VERSION,
        "layer_version": LAYER_VERSION,
        "created_at": _now(),
        "mode": mode,
        "role_taxonomy_version": "1.0.0",
        "source_handoff_id": _stable("LYH-", [m["knowledge_material_id"] for m in materials]),
        "source_handoff_version": "1.0.0",
        "design_intent": {"statement": design_intent or "Feeling-driven research formula"},
        "target_feeling_summary": {
            "shared_targets": [{"dimension_id": d, "band": _up(b)}
                               for d, b in sorted(feeling_targets.items())
                               if _up(b) in BAND_FACTORS],
        },
        "target_dimension_coverage": {
            "target_count": len(diagnostics["target_dimensions"]),
            "covered_count": len(diagnostics["covered_dimensions"]),
            "coverage_ratio": diagnostics["coverage_ratio"],
            "uncovered_dimensions": diagnostics["uncovered_dimensions"],
        },
        "candidate_assessment": [
            {
                "knowledge_material_id": c["supplier_material_id"],
                "material_name": c["material_name"],
                "retrieval_score": c["retrieval_score"],
                "selected": c["supplier_material_id"] in {m["knowledge_material_id"] for m in materials},
                "matched_dimensions": c["matched_dimensions"],
                "conflicting_dimensions": c["conflicting_dimensions"],
                "unknown_dimensions": c["unknown_dimensions"],
                "dimension_assessment": c["dimension_assessment"],
            }
            for c in candidates
        ],
        "selected_materials": materials,
        "rejected_materials": [],
        "deferred_materials": [
            {"knowledge_material_id": c["supplier_material_id"], "material_name": c["material_name"],
             "reason": "NOT_SELECTED_BY_COVERAGE_GREEDY"}
            for c in candidates
            if c["supplier_material_id"] not in {m["knowledge_material_id"] for m in materials}
        ],
        "core_accord": core_accord,
        "supporting_accords": [],
        "lift_system": lift_system,
        "body_system": {"members": body_ids},
        "bridge_system": bridge_system,
        "diffusion_system": diffusion_system,
        "texture_system": {"members": members({"TRACE_EFFECT", "MODIFIER"})},
        "contrast_system": {"members": []},
        "base_support": base_support,
        "fixation_support": {"members": members({"BASE_SUPPORT"})},
        "trace_effects": trace_effects,
        "temporal_view": {"semantics": "DERIVED_FROM_TEMPORAL_POSITION_RESEARCH"},
        "relation_assessment": [],
        "relation_decisions": [],
        "generator_constraints": [],
        "soft_objectives": objectives,
        "architecture_risks": _risks(diagnostics, materials, dimension_evidence, candidates),
        "identity_blockers": [
            {"knowledge_material_id": m["knowledge_material_id"],
             "reason": "NO_VERIFIED_CANONICAL_ID"}
            for m in materials if not m.get("canonical_material_id")
        ],
        "unknowns": [
            {"scope": "role_assignment", "reason": "UNKNOWN_FIELDS_DEFAULTED",
             "detail": m["role_decision_provenance"]["basis"]}
            for m in materials
            if "UNKNOWN" in m["role_decision_provenance"]["basis"]
        ],
        "unresolved_issues": [
            "SUPPLIER_SENSORY_VECTORS_NOT_BATCH_VERIFIED",
            "NO_SAFETY_EVALUATION",
            "NO_SUPPLIER_RESOLUTION",
        ],
        "reasoning_summary": _summary(materials, diagnostics),
        "selection_diagnostics": diagnostics,
        "architecture_status": "ARCHITECTURE_RESEARCH_ONLY",
        "production_eligible": False,
        "boundary": _boundary(),
    }
    return arch


def build_band_objectives(
    materials: Sequence[Mapping[str, Any]],
    feeling_targets: Mapping[str, str],
) -> list[dict[str, Any]]:
    """把 ordinal band 转成求解器相对权重因子。

    沿用 SUNSHINE Core orchestrator._band_objectives 的定义：
    只调相对权重，不改极性，不是百分比。
    """
    objectives: list[dict[str, Any]] = []
    for m in materials:
        dims = set(m.get("supports_dimensions") or []) | set(m.get("matched_dimensions") or [])
        dims -= {d['dimension'] for d in m.get('dimension_assessment') or []
                 if d.get('used_for_feeling') is False}
        bands = [BAND_FACTORS[_up(feeling_targets[d])]
                 for d in dims if _up(feeling_targets.get(d)) in BAND_FACTORS]
        if not bands:
            continue
        factor = sum(bands) / len(bands)
        strength = STRENGTH_SCORE.get(_up(m.get("strength_research")), 0.5)
        present = {_up(feeling_targets[d]) for d in dims if _up(feeling_targets.get(d)) in BAND_FACTORS}
        if "HIGH" in present:
            factor *= 0.80 + 0.40 * strength
        elif "LOW" in present:
            factor *= 1.20 - 0.40 * strength
        objectives.append({
            "type": "TARGET_BAND_WEIGHT",
            "members": [m["knowledge_material_id"]],
            "factor": f"{factor:.4f}",
            "target_bands": sorted(present),
            "prescriptive": False,
            "semantics": "RELATIVE_FEELING_TARGET_EMPHASIS",
        })
    return objectives


def _risks(diagnostics: Mapping[str, Any], materials=(), dimension_evidence=(), candidates=()) -> list[dict[str, Any]]:
    risks: list[dict[str, Any]] = []
    if diagnostics.get("uncovered_dimensions"):
        risks.append({
            "type": "FEELING_COVERAGE_GAP",
            "severity": "MEDIUM",
            "dimensions": diagnostics['uncovered_dimensions'],
            "detail": f"未覆盖维度: {diagnostics['uncovered_dimensions']}",
        })
    if diagnostics.get("stopping_rule") == "NO_FURTHER_COVERAGE":
        risks.append({
            "type": "POOL_EXHAUSTED_BEFORE_TARGET_COUNT",
            "severity": "LOW",
            "detail": "可覆盖的候选已用尽",
        })
    synthetic = any(candidate.get("product_type") == "SYNTHETIC_DEMO" for candidate in candidates)
    risks.append({
        "type": "SYNTHETIC_DEMO_PROFILES" if synthetic else "SENSORY_VECTORS_FROM_PUBLIC_REFERENCES",
        "severity": "MEDIUM",
        "detail": "使用虚拟演示画像，仅用于链路验证。" if synthetic else
                  "感觉向量源自公开文献，非林缘批次实测；同一香型家族向量可能重合。",
    })
    for candidate in candidates:
        excluded = [entry for entry in candidate.get('dimension_assessment') or []
                    if entry.get('used_for_feeling') is False]
        if excluded:
            risks.append({'type': 'MATERIAL_LABEL_PENDING_REVIEW', 'severity': 'MEDIUM',
                          'dimensions': [e['dimension'] for e in excluded],
                          'applies_to': [candidate['supplier_material_id']],
                          'reason_code': 'DIMENSION_SPECIFIC_SUPPORT_NOT_ESTABLISHED',
                          'adoption_status': 'EVIDENCE_PENDING_REVIEW',
                          'reference_status': 'PENDING_VERIFICATION',
                          'review_ids': sorted({e['review_id'] for e in excluded if e.get('review_id')}),
                          'detail': '原始等级保留；依据待核实，本维度不用于冲突、覆盖、检索分或数值目标。'})
    for material in materials:
        unreferenced = [entry['dimension'] for entry in material.get('dimension_assessment') or []
                        if entry.get('observed') in BAND_FACTORS
                        and entry.get('used_for_feeling') is not False
                        and not (entry.get('evidence_refs') or entry.get('evidence_provenance_ids'))]
        if unreferenced:
            risks.append({'type': 'MATERIAL_PROFILE_REFERENCE_GAP', 'severity': 'MEDIUM',
                          'dimensions': unreferenced, 'applies_to': [material['knowledge_material_id']],
                          'detail': '原料画像有强弱标注但缺少逐维来源引用，尚未独立核实。'})
        dimensions = material.get('conflicts_dimensions') or []
        if not dimensions:
            continue
        evidence_refs = []
        for entry in material.get('dimension_assessment') or []:
            if entry.get('dimension') in dimensions:
                evidence_refs.extend(entry.get('evidence_refs') or [])
                evidence_refs.extend(entry.get('evidence_provenance_ids') or [])
        risks.append({
            'type': 'FEELING_TARGET_CONFLICT', 'severity': 'MEDIUM',
            'dimensions': dimensions, 'applies_to': [material['knowledge_material_id']],
            'evidence_refs': evidence_refs,
            'detail': '已选材料画像与目标方向存在冲突；并非最终混合气味的实闻结论。',
        })
    for index, risk in enumerate(risks):
        risk['public_risk_code'] = f'R-{index+1:02}'
        risk['risk_type'] = risk['type']
        risk.setdefault('dimensions', [])
        risk.setdefault('applies_to', [])
        risk.setdefault('evidence_refs', [])
        risk['input_evidence_refs'] = [
            {'dimension': entry['dimension'], 'source_id': entry['sourceId']}
            for entry in dimension_evidence
            if entry.get('dimension') in risk['dimensions'] and entry.get('sourceId')
        ]
        risk.setdefault('reference_status', 'RECORDED' if risk['evidence_refs'] else 'MISSING_REFERENCE')
        risk['risk_ref'] = _stable('RISK-', {
            'type': risk['type'], 'dimensions': risk['dimensions'], 'members': risk['applies_to'],
        })
    return risks


def _boundary() -> dict[str, Any]:
    return {
        "formula_generation_in_scope": False,
        "generated_amounts_present": False,
        "dose_decision_in_scope": False,
        "supplier_resolution_in_scope": False,
        "safety_evaluation_in_scope": False,
        "physical_validation": "NO_PHYSICAL_VALIDATION_CLAIMED",
        "generative_decision_is_evidence": False,
        "role_assignment_is_design_judgement": True,
    }


def _summary(materials: Sequence[Mapping[str, Any]], diagnostics: Mapping[str, Any]) -> str:
    counts: dict[str, int] = {}
    for m in materials:
        counts[m["formula_structural_role"]] = counts.get(m["formula_structural_role"], 0) + 1
    parts = ", ".join(f"{k}×{v}" for k, v in sorted(counts.items()))
    return (
        f"按边际感觉覆盖选出 {len(materials)} 个原料（{parts}）；"
        f"覆盖 {diagnostics['covered_count']}/{diagnostics['target_count']} 个目标维度"
        f"（{diagnostics['coverage_ratio']*100:.0f}%）。"
        f"角色为生成式设计判断，最终比例由数值求解器决定。"
    )
