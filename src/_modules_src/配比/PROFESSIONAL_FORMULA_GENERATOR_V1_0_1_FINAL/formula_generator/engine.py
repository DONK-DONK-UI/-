"""Professional Formula Generator V1.0.1 numeric semantic closure."""

from __future__ import annotations

import copy
import hashlib
import json
from decimal import Decimal, ROUND_FLOOR, getcontext
from typing import Any

from constraints.consumption import consume_architecture_constraints
from generator.runtime import validate_generation_input
from solver.hierarchy import hierarchical_targets
from solver.joint import solve_joint_hard_constraints
from validator.status_gate import reconcile_candidate_status

getcontext().prec = 40
VERSION = "1.0.1"
FORMULA_BASIS = "CANONICAL_CONCENTRATE_W_W_100"
DISPLAY_QUANTUM = Decimal("0.0001")
TOTAL = Decimal("100")
PARTICIPATION_PRIORS = {"DOMINANT": Decimal("8"), "PRIMARY": Decimal("5"), "SECONDARY": Decimal("3"), "MODIFIER": Decimal("1.5"), "TRACE": Decimal("0.12")}
ROLE_FACTORS = {"CORE": Decimal("1.40"), "SUPPORT": Decimal("1"), "BRIDGE": Decimal("0.70"), "MODIFIER": Decimal("0.45"), "TRACE_EFFECT": Decimal("0.12"), "BASE_SUPPORT": Decimal("0.85")}


def _d(value: Any) -> Decimal:
    return Decimal(str(value))


def _canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _stable_id(prefix: str, value: Any) -> str:
    return prefix + hashlib.sha256(_canonical_json(value).encode()).hexdigest()[:20].upper()


def _identity_preflight(selected: list[dict[str, Any]], mode: str) -> dict[str, Any]:
    records, blockers = [], []
    for material in selected:
        canonical = material.get("canonical_material_id")
        verified = bool(canonical) and material.get("identity_status") in {"VERIFIED", "CANONICAL_VERIFIED"}
        records.append({"knowledge_material_id": material.get("knowledge_material_id"), "canonical_material_id": canonical,
                        "identity_status": material.get("identity_status") or "UNRESOLVED", "production_eligible": verified})
        if not verified:
            blockers.append({"knowledge_material_id": material.get("knowledge_material_id"), "material_name": material.get("material_name"),
                             "reason": "IDENTITY_UNRESOLVED" if not canonical else "IDENTITY_NOT_VERIFIED"})
    return {"mode": mode, "status": "PASS" if not blockers else ("IDENTITY_BLOCKED" if mode == "STRICT_PRODUCTION" else "RESEARCH_ONLY"),
            "records": records, "blockers": blockers, "canonical_id_auto_invention": False}


def _architecture_priors(architecture: dict[str, Any]) -> tuple[dict[str, Decimal], dict[str, list[str]]]:
    selected = architecture.get("selected_materials", [])
    memberships: dict[str, list[str]] = {m["knowledge_material_id"]: [] for m in selected}
    for mid in architecture.get("core_accord", {}).get("members", []):
        if mid in memberships: memberships[mid].append("CORE_ACCORD")
    for index, accord in enumerate(architecture.get("supporting_accords", []), 1):
        for mid in accord.get("members", []):
            if mid in memberships: memberships[mid].append(f"SUPPORTING_ACCORD_{index}")
    for key in ["lift_system", "body_system", "bridge_system", "diffusion_system", "texture_system", "contrast_system", "base_support", "fixation_support", "trace_effects"]:
        for mid in architecture.get(key, {}).get("members", []):
            if mid in memberships: memberships[mid].append(key.upper())
    priorities = {}
    for material in selected:
        mid = material["knowledge_material_id"]
        participation = material.get("formula_participation_level") or "SECONDARY"
        role = material.get("formula_structural_role") or "SUPPORT"
        # Solver initialization prior, not evidence and not a percentage.
        membership_prior = Decimal("1") + Decimal("0.10") * Decimal(max(len(memberships[mid]) - 1, 0))
        priorities[mid] = PARTICIPATION_PRIORS.get(participation, Decimal("2")) * ROLE_FACTORS.get(role, Decimal("1")) * membership_prior
    return priorities, memberships


def _supplemental_handoff_constraints(architecture: dict[str, Any], handoff: dict[str, Any] | None) -> dict[str, Any]:
    # Architecture constraints are primary. Handoff is not independently reinterpreted when they exist.
    if architecture.get("generator_constraints"):
        return {"hard_constraints": [], "soft_objectives": [], "dose_conversion_records": [], "ratio_records": [], "warnings": []}
    synthetic = copy.deepcopy(architecture)
    synthetic["generator_constraints"] = []
    return consume_architecture_constraints(synthetic, handoff)


def _round_balanced(values: dict[str, Decimal]) -> dict[str, Decimal]:
    units_total = int(TOTAL / DISPLAY_QUANTUM)
    exact = {k: v / DISPLAY_QUANTUM for k, v in values.items()}
    floors = {k: int(v.to_integral_value(rounding=ROUND_FLOOR)) for k, v in exact.items()}
    remainder = units_total - sum(floors.values())
    order = sorted(values, key=lambda k: (-(exact[k] - floors[k]), k))
    for key in order[:remainder]: floors[key] += 1
    return {key: Decimal(floors[key]) * DISPLAY_QUANTUM for key in sorted(values)}


def _apply_soft_objectives(targets: dict[str, Decimal], soft: list[dict[str, Any]]) -> tuple[dict[str, Decimal], list[str]]:
    targets = dict(targets); warnings = []; weights = {key: Decimal("1") for key in targets}
    for objective in soft:
        typ, members = objective.get("type"), objective.get("members", [])
        if typ == "TARGET_BAND_WEIGHT" and len(members) == 1 and members[0] in targets:
            # Band factors are relative priors emitted by the architecture layer.
            # Validate them here so malformed architecture data cannot create a
            # negative/NaN solver target or silently disappear from the ledger.
            try:
                factor = _d(objective.get("factor", "1"))
            except Exception:
                warnings.append(f"INVALID_TARGET_BAND_WEIGHT:{objective.get('constraint_id')}")
                continue
            if not factor.is_finite() or factor <= 0:
                warnings.append(f"INVALID_TARGET_BAND_WEIGHT:{objective.get('constraint_id')}")
                continue
            mid = members[0]
            targets[mid] *= factor
        elif typ == "OBSERVATIONAL_DOSE_PRIOR" and len(members) == 1 and members[0] in targets and objective.get("target") is not None:
            weight = _d(objective.get("weight", "1")); mid = members[0]
            targets[mid] = (targets[mid] * weights[mid] + _d(objective["target"]) * weight) / (weights[mid] + weight); weights[mid] += weight
        elif typ == "OBSERVATIONAL_RATIO_PRIOR" and len(members) == 2 and objective.get("ratio") is not None and set(members).issubset(targets):
            ratio = _d(objective["ratio"]); pair = targets[members[0]] + targets[members[1]]
            if ratio > 0: targets[members[0]], targets[members[1]] = pair * ratio / (ratio + 1), pair / (ratio + 1)
        elif typ == "OVERPOWER_AVOIDANCE": warnings.append(f"OVERPOWER_WITHOUT_NUMERIC_THRESHOLD:{objective.get('constraint_id')}")
        elif typ == "RATIO_DEPENDENT_OBJECTIVE": warnings.append(f"RATIO_DEPENDENT_WITHOUT_TARGET_RATIO:{objective.get('constraint_id')}")
    return targets, warnings


def _basis_for(mid: str, model: dict[str, Any]) -> tuple[str, str, dict[str, list[str]]]:
    refs = {"dose": [], "ratio": [], "interaction": [], "knowledge": []}; basis, confidence = "ARCHITECTURE_PRIOR", "LOW"
    for item in model.get("hard_constraints", []) + model.get("soft_objectives", []):
        if mid not in item.get("members", []): continue
        refs["knowledge"].extend(item.get("source_refs", [])); typ = item.get("type", "")
        if "DOSE" in typ: refs["dose"].append(item.get("constraint_id")); basis, confidence = "DIRECT_NUMERIC_EVIDENCE", "MEDIUM"
        if "RATIO" in typ: refs["ratio"].append(item.get("constraint_id")); basis, confidence = "RATIO_CONSTRAINED", "MEDIUM"
        if typ in {"NEGATIVE_THRESHOLD", "CONDITIONAL_NUMERIC"}: refs["interaction"].append(item.get("constraint_id"))
    return basis, confidence, {k: sorted({x for x in v if x}) for k, v in refs.items()}


def _candidate(request: dict[str, Any], architecture: dict[str, Any], model: dict[str, Any], values: dict[str, Decimal], preflight: dict[str, Any], hierarchy: dict[str, Any], warnings: list[str]) -> dict[str, Any]:
    rounded = _round_balanced(values); selected_map = {m["knowledge_material_id"]: m for m in architecture.get("selected_materials", [])}; ingredients = []
    for mid in sorted(rounded):
        material = selected_map[mid]; basis, confidence, refs = _basis_for(mid, model)
        ingredients.append({"knowledge_material_id": mid, "canonical_material_id": material.get("canonical_material_id"), "material_name": material.get("material_name"),
                            "formula_structural_role": material.get("formula_structural_role"), "formula_functional_role": material.get("formula_functional_role"),
                            "participation_level": material.get("formula_participation_level"), "percentage_w_w": format(rounded[mid], ".4f"), "numeric_basis": basis,
                            "dose_constraint_refs": refs["dose"], "ratio_constraint_refs": refs["ratio"], "interaction_constraint_refs": refs["interaction"],
                            "knowledge_evidence_refs": refs["knowledge"], "numeric_confidence": confidence, "production_eligible": request.get("generation_mode") == "STRICT_PRODUCTION",
                            "provenance_chain": ["ARCHITECTURE_CONSTRAINT_LEDGER", "DOSE_BASIS_GATE", "ARCHITECTURE_ROLE", "SYSTEM_ALLOCATION", "JOINT_SOLVER", "DISPLAY_ROUNDING"]})
    is_synthetic = str(architecture.get("architecture_id", "")).startswith("FAP-111")
    warning_list = warnings + ["CANONICAL_CANDIDATE_NOT_SUPPLIER_FORMULA", "SAFETY_NOT_EVALUATED", "PHYSICAL_VALIDATION_NOT_PERFORMED"]
    if is_synthetic: warning_list.append("SYNTHETIC_TEST_FIXTURE")
    return {"formula_candidate_id": _stable_id("CFC-", {"architecture_id": architecture.get("architecture_id"), "mode": request.get("generation_mode"), "ingredients": [(i["knowledge_material_id"], i["percentage_w_w"]) for i in ingredients]}),
            "formula_candidate_version": VERSION, "created_at": request.get("created_at") or "1970-01-01T00:00:00Z", "generation_mode": request.get("generation_mode"),
            "formula_basis": FORMULA_BASIS, "source_handoff_id": architecture.get("source_handoff_id"), "source_architecture_id": architecture.get("architecture_id"),
            "source_architecture_version": architecture.get("architecture_version"), "solver_version": VERSION, "constraint_model_version": VERSION,
            "design_intent": architecture.get("design_intent", {}), "target_feeling_summary": architecture.get("target_feeling_summary", {}), "ingredients": ingredients,
            "total_percentage": "100.0000", "rounding_policy": "LARGEST_REMAINDER_4DP_V1", "hard_constraints": model.get("hard_constraints", []),
            "soft_objectives": model.get("soft_objectives", []), "constraint_results": {"hard_constraints_satisfied": True, "soft_constraints_are_not_hard_limits": True},
            "target_coverage_snapshot": architecture.get("target_dimension_coverage", {}),
            "architecture_risks": copy.deepcopy(architecture.get("architecture_risks", [])),
            "identity_blockers": preflight.get("blockers", []), "unknowns": [], "warnings": sorted(set(warning_list)),
            "safety_status": "NOT_EVALUATED", "supplier_resolution_status": "NOT_RESOLVED", "physical_validation_status": "NOT_VALIDATED",
            "generation_explanation": "Architecture-first two-stage system allocation, within-system material allocation, evidence-gated constraints, joint hard feasibility and balanced rounding.",
            "provenance": {"generator_decisions_are_evidence": False, "canonical_id_auto_invention": False, "historical_dose_is_safety_limit": False,
                           "architecture_is_primary_numeric_source": True, "hierarchical_allocation": hierarchy},
            "candidate_status": "FORMULA_RESEARCH_ONLY", "production_eligible": request.get("generation_mode") == "STRICT_PRODUCTION",
            "dose_conversion_records": model.get("dose_conversion_records", []), "constraint_consumption_ledger": model.get("constraint_consumption_ledger", []),
            "system_allocations": hierarchy.get("system_allocations", []), "within_system_allocations": hierarchy.get("within_system_allocations", {}),
            "final_validation": None, "real_data_status": {"synthetic": is_synthetic}}


def validate_candidate(candidate: dict[str, Any], architecture: dict[str, Any]) -> dict[str, Any]:
    errors = []; selected = {m.get("knowledge_material_id") for m in architecture.get("selected_materials", [])}
    rejected = {m.get("knowledge_material_id") for m in architecture.get("rejected_materials", [])}; deferred = {m.get("knowledge_material_id") for m in architecture.get("deferred_materials", [])}
    ingredients = candidate.get("ingredients", []); ids = [i.get("knowledge_material_id") for i in ingredients]
    if len(ids) != len(set(ids)): errors.append("DUPLICATE_MATERIAL")
    if not set(ids).issubset(selected): errors.extend(["ARCHITECTURE_MEMBERSHIP_VIOLATED", "MATERIAL_OUTSIDE_ARCHITECTURE"])
    if set(ids) & rejected: errors.append("REJECTED_MATERIAL_REINTRODUCED")
    if set(ids) & deferred: errors.append("DEFERRED_MATERIAL_REINTRODUCED")
    try: amounts = [_d(i["percentage_w_w"]) for i in ingredients]
    except Exception: amounts = []; errors.append("INVALID_PERCENTAGE")
    if any(v < 0 for v in amounts): errors.append("NEGATIVE_PERCENTAGE")
    if any(v == 0 for v in amounts): errors.append("ZERO_PERCENTAGE_ACTIVE_INGREDIENT")
    if not amounts or sum(amounts) != TOTAL: errors.extend(["TOTAL_INVALID", "TOTAL_NOT_100_0000"])
    if candidate.get("formula_basis") != FORMULA_BASIS: errors.append("INVALID_FORMULA_BASIS")
    if candidate.get("safety_status") != "NOT_EVALUATED": errors.append("INVALID_SAFETY_CLAIM")
    if candidate.get("supplier_resolution_status") != "NOT_RESOLVED": errors.append("INVALID_SUPPLIER_CLAIM")
    if candidate.get("physical_validation_status") != "NOT_VALIDATED": errors.append("INVALID_PHYSICAL_VALIDATION_CLAIM")
    if candidate.get("generation_mode") == "STRICT_PRODUCTION" and any(not i.get("canonical_material_id") for i in ingredients): errors.append("STRICT_IDENTITY_MISSING")
    selected_map = {m.get("knowledge_material_id"): m for m in architecture.get("selected_materials", [])}
    for ingredient in ingredients:
        source = selected_map.get(ingredient.get("knowledge_material_id"), {})
        if ingredient.get("formula_structural_role") != source.get("formula_structural_role"): errors.append("STRUCTURAL_ROLE_CHANGED")
        if ingredient.get("participation_level") != source.get("formula_participation_level"): errors.append("PARTICIPATION_LEVEL_CHANGED")
    amount_by_id = {i.get("knowledge_material_id"): _d(i.get("percentage_w_w", 0)) for i in ingredients}
    for constraint in candidate.get("hard_constraints", []):
        typ, members = constraint.get("type"), constraint.get("members", [])
        if typ in {"HARD_BOUND", "DOSE_BOUND"}:
            for mid in members:
                value = amount_by_id.get(mid)
                if value is None: errors.append("HARD_BOUND_VIOLATED"); continue
                if constraint.get("minimum") is not None and value < _d(constraint["minimum"]): errors.append("HARD_BOUND_VIOLATED")
                if constraint.get("maximum") is not None and value > _d(constraint["maximum"]): errors.append("HARD_BOUND_VIOLATED")
        if typ in {"HARD_RATIO", "RATIO"} and len(members) == 2 and set(members).issubset(amount_by_id):
            if abs(amount_by_id[members[0]] / amount_by_id[members[1]] - _d(constraint.get("ratio"))) > Decimal("0.001"): errors.append("HARD_RATIO_VIOLATED")
        if typ == "HARD_RATIO_RANGE" and len(members) == 2 and set(members).issubset(amount_by_id):
            actual = amount_by_id[members[0]] / amount_by_id[members[1]]
            if actual < _d(constraint["ratio_min"]) or actual > _d(constraint["ratio_max"]): errors.append("HARD_RATIO_VIOLATED")
    if not all(i.get("provenance_chain") and "ARCHITECTURE_CONSTRAINT_LEDGER" in i.get("provenance_chain", []) for i in ingredients): errors.append("INCOMPLETE_NUMERIC_PROVENANCE")
    return {"numeric_validator_version": VERSION, "status": "PASS" if not errors else "FAIL", "errors": sorted(set(errors)),
            "checks": {"architecture_membership": "ARCHITECTURE_MEMBERSHIP_VIOLATED" not in errors, "total_100": "TOTAL_INVALID" not in errors,
                       "nonnegative": "NEGATIVE_PERCENTAGE" not in errors, "identity_gate": "STRICT_IDENTITY_MISSING" not in errors,
                       "hard_constraints": not any(x.startswith("HARD_") for x in errors), "rounding": "TOTAL_INVALID" not in errors}}


def generate_formula(request: dict[str, Any]) -> dict[str, Any]:
    architecture = request.get("architecture") or {}; mode = request.get("generation_mode", "RESEARCH")
    input_error = validate_generation_input(request)
    if input_error:
        status = "NUMERIC_EVIDENCE_INSUFFICIENT" if input_error == "NO_SELECTED_MATERIALS" else "INVALID_INPUT"
        return {"result_version": VERSION, "status": status, "candidate": None, "diagnostics": [{"reason": input_error}]}
    selected = architecture.get("selected_materials"); ids = [m.get("knowledge_material_id") for m in selected]
    preflight = _identity_preflight(selected, mode)
    if mode == "STRICT_PRODUCTION" and preflight["blockers"]: return {"result_version": VERSION, "status": "IDENTITY_BLOCKED", "candidate": None, "identity_preflight": preflight, "diagnostics": preflight["blockers"]}
    ledger = consume_architecture_constraints(architecture, request.get("handoff")); supplemental = _supplemental_handoff_constraints(architecture, request.get("handoff"))
    for key in ["hard_constraints", "soft_objectives", "dose_conversion_records", "ratio_records", "warnings"]:
        ledger[key] = sorted(set(ledger.get(key, []) + supplemental.get(key, []))) if key == "warnings" else ledger.get(key, []) + supplemental.get(key, [])
    # Architecture-emitted band objectives are first-class solver inputs. Keep
    # them in the model and apply them before hierarchical allocation.
    architecture_soft = copy.deepcopy(architecture.get("soft_objectives") or [])
    all_soft = architecture_soft + ledger.get("soft_objectives", []) + copy.deepcopy((request.get("numeric_overrides") or {}).get("soft_objectives", []))
    priors, memberships = _architecture_priors(architecture); targets, soft_warnings = _apply_soft_objectives(priors, all_soft)
    hierarchical, hierarchy_report = hierarchical_targets(architecture, targets)
    hard = [{"constraint_id": "HC-TOTAL", "type": "TOTAL_EQUALS", "value": "100"}, {"constraint_id": "HC-MEMBERSHIP", "type": "ARCHITECTURE_MEMBERSHIP", "members": sorted(ids)}, {"constraint_id": "HC-NONNEGATIVE", "type": "NONNEGATIVE", "members": sorted(ids)}]
    hard.extend(ledger.get("hard_constraints", [])); hard.extend(copy.deepcopy((request.get("numeric_overrides") or {}).get("hard_constraints", [])))
    soft = all_soft
    solved = solve_joint_hard_constraints(hierarchical, hard)
    base_model = {"constraint_model_version": VERSION, "formula_basis": FORMULA_BASIS, "hard_constraints": hard, "soft_objectives": soft,
                  "constraint_consumption_ledger": ledger.get("constraint_consumption_ledger", []), "total_tolerance": "0.0000", "historical_dose_is_safety_limit": False}
    if not solved.get("feasible"):
        return {"result_version": VERSION, "status": "CONSTRAINT_INFEASIBLE", "candidate": None, "identity_preflight": preflight, "constraint_model": base_model,
                "violated_constraints": solved.get("violated_constraints", []), "unsatisfied_core": solved.get("unsatisfied_core", []), "infeasibility_reason": "JOINT_HARD_CONSTRAINT_MODEL_INFEASIBLE"}
    model = {**base_model, "variables": [{"material_id": mid, "initial_prior": str(priors[mid]), "systems": memberships.get(mid, [])} for mid in sorted(priors)],
             "dose_conversion_records": ledger.get("dose_conversion_records", []), "ratio_records": ledger.get("ratio_records", []),
             "relation_numeric_interpretations": ledger.get("relation_numeric_interpretations", []), "architecture_risk_consumption": ledger.get("architecture_risk_consumption", [])}
    candidate = _candidate(request, architecture, model, solved["values"], preflight, hierarchy_report, ledger.get("warnings", []) + soft_warnings)
    final_validation = validate_candidate(candidate, architecture); candidate["final_validation"] = final_validation
    candidate["candidate_status"] = reconcile_candidate_status(mode, final_validation)
    if final_validation["status"] != "PASS":
        candidate["production_eligible"] = False
        return {"result_version": VERSION, "status": candidate["candidate_status"], "candidate": candidate, "constraint_model": model, "identity_preflight": preflight, "validation": final_validation}
    candidate["production_eligible"] = mode == "STRICT_PRODUCTION"
    return {"result_version": VERSION, "status": candidate["candidate_status"], "candidate": candidate, "constraint_model": model, "identity_preflight": preflight,
            "validation": final_validation, "hierarchical_allocation": hierarchy_report, "dose_semantics": ledger.get("dose_conversion_records", []),
            "numeric_evidence_status": "AVAILABLE" if ledger.get("dose_conversion_records") or ledger.get("ratio_records") else "LIMITED"}


def explain_candidate(candidate: dict[str, Any]) -> dict[str, Any]:
    return {"formula_candidate_id": candidate.get("formula_candidate_id"), "formula_basis": candidate.get("formula_basis"),
            "ingredients": [{"knowledge_material_id": i.get("knowledge_material_id"), "percentage_w_w": i.get("percentage_w_w"), "numeric_basis": i.get("numeric_basis"),
                             "numeric_confidence": i.get("numeric_confidence"), "provenance_chain": i.get("provenance_chain"),
                             "constraint_refs": sorted(set(i.get("dose_constraint_refs", []) + i.get("ratio_constraint_refs", []) + i.get("interaction_constraint_refs", [])))} for i in candidate.get("ingredients", [])],
            "boundary": "CANONICAL CANDIDATE ONLY; NOT SAFETY, SUPPLIER OR PHYSICAL VALIDATION"}
