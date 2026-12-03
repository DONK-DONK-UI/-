"""Architecture-first constraint consumption with a complete ledger."""

from __future__ import annotations

from typing import Any

from .dose import classify_dose_evidence
from .relations import interpret_relation

SUPPORTED_TYPES = {"DOSE_OBSERVATION", "RATIO_OBSERVATION", "INTERACTION_CONSTRAINT",
                   "KNOWLEDGE_RISK", "FAILURE_MODE", "REMEDY_REFERENCE"}


def _ratio_from_observation(observation: dict[str, Any]) -> tuple[list[Any], Any, Any, Any]:
    raw = observation.get("raw_payload") or {}
    members = raw.get("members") or raw.get("material_ids") or [raw.get("material_a"), raw.get("material_b")]
    ratio = raw.get("ratio") if raw.get("ratio") is not None else raw.get("a_to_b")
    if ratio is None:
        ratio = raw.get("ratio_a_to_b")
    return members, ratio, raw.get("ratio_min"), raw.get("ratio_max")


def consume_architecture_constraints(architecture: dict[str, Any], handoff: dict[str, Any] | None) -> dict[str, Any]:
    selected = {m.get("knowledge_material_id") for m in architecture.get("selected_materials", [])}
    observations = (handoff or {}).get("observational_constraints", {})
    dose_index = {d.get("observation_id"): d for d in observations.get("dose_evidence", [])}
    ratio_index = {r.get("observation_id"): r for r in observations.get("ratio_evidence", [])}
    ledger, dose_records, ratio_records, hard, soft, warnings = [], [], [], [], [], []
    seen = set()
    for gc in architecture.get("generator_constraints", []):
        cid = gc.get("constraint_id")
        ctype = gc.get("constraint_type")
        source_refs = list(gc.get("source_refs", []))
        applies = list(gc.get("applies_to", []))
        entry = {"constraint_id": cid, "source": "FORMULA_ARCHITECTURE_PLAN_V1.0.1",
                 "constraint_type": ctype, "status": None, "numeric_effect": "NONE",
                 "solver_effect": "NONE", "evidence_refs": source_refs, "reason": None}
        if not cid or not ctype:
            entry.update(status="INVALID", reason="MISSING_CONSTRAINT_ID_OR_TYPE")
        elif cid in seen:
            entry.update(status="DUPLICATE", reason="DUPLICATE_ARCHITECTURE_CONSTRAINT_ID")
        elif ctype not in SUPPORTED_TYPES:
            entry.update(status="UNSUPPORTED", reason="UNSUPPORTED_CONSTRAINT_TYPE_EXPLICITLY_RECORDED")
        elif applies and not set(applies).issubset(selected):
            entry.update(status="NOT_APPLICABLE", reason="APPLIES_TO_MATERIAL_OUTSIDE_SELECTED_ARCHITECTURE")
        elif ctype == "DOSE_OBSERVATION":
            matched = [dose_index[x] for x in source_refs if x in dose_index]
            if not matched:
                entry.update(status="BLOCKED_BY_MISSING_DATA", reason="REFERENCED_DOSE_EVIDENCE_NOT_FOUND")
            else:
                records = [classify_dose_evidence(item) for item in matched]
                for record in records:
                    record["material_id"] = applies[0] if len(applies) == 1 else None
                    record["architecture_constraint_id"] = cid
                    dose_records.append(record)
                    if record["convertibility"] and len(applies) == 1:
                        item = {"constraint_id": f"DOSE-{cid}-{record['observation_id']}",
                                "type": "OBSERVATIONAL_DOSE_PRIOR", "members": applies,
                                "target": record["converted_value"], "weight": "2",
                                "source_refs": record["evidence_ref"], "semantics": record["evidence_type"],
                                "conversion_rule_id": record["conversion_rule_id"]}
                        if record["evidence_type"] == "SAFETY_LIMIT" and record["safety_limit"] and record["prescriptive"]:
                            item.update(type="HARD_BOUND", minimum="0", maximum=record["converted_value"])
                            hard.append(item)
                        else:
                            soft.append(item)
                compatible = [r for r in records if r["convertibility"]]
                if compatible:
                    entry.update(status="CONSUMED", numeric_effect="CANONICAL_PERCENTAGE_PRIOR", solver_effect="SOFT_OBJECTIVE_OR_EXPLICIT_SAFETY_BOUND", reason="UNIT_BASIS_CONTEXT_GATE_PASSED")
                else:
                    entry.update(status="BLOCKED_BY_MISSING_DATA", numeric_effect="CONTEXT_WARNING_ONLY", solver_effect="CONFIDENCE_DOWNGRADE", reason="DOSE_NOT_CANONICALLY_CONVERTIBLE")
                    warnings.append(f"DOSE_NOT_NUMERICALLY_CONSUMED:{cid}")
        elif ctype == "RATIO_OBSERVATION":
            matched = [ratio_index[x] for x in source_refs if x in ratio_index]
            usable = []
            for obs in matched:
                members, ratio, ratio_min, ratio_max = _ratio_from_observation(obs)
                if len(members) == 2 and set(members).issubset(selected) and (ratio is not None or ratio_min is not None or ratio_max is not None):
                    record = {"constraint_id": f"RATIO-{cid}-{obs.get('observation_id')}", "members": members,
                              "ratio": str(ratio) if ratio is not None else None,
                              "ratio_min": str(ratio_min) if ratio_min is not None else None,
                              "ratio_max": str(ratio_max) if ratio_max is not None else None,
                              "semantics": obs.get("ratio_semantics"), "prescriptive": bool(obs.get("prescriptive")),
                              "source_refs": obs.get("evidence_refs", []), "architecture_constraint_id": cid}
                    ratio_records.append(record)
                    usable.append(record)
                    constraint = {**record, "type": "OBSERVATIONAL_RATIO_PRIOR", "weight": "2"}
                    if record["prescriptive"] and record["semantics"] == "EVIDENCE_BACKED_RECOMMENDATION":
                        constraint["type"] = "HARD_RATIO_RANGE" if ratio is None else "HARD_RATIO"
                        hard.append(constraint)
                    else:
                        soft.append(constraint)
            if usable:
                entry.update(status="CONSUMED", numeric_effect="EXPLICIT_RATIO_PRIOR", solver_effect="SOFT_RATIO_OBJECTIVE_OR_EXPLICIT_HARD_RATIO", reason="EXPLICIT_RATIO_EVIDENCE_FOUND_FOR_SELECTED_MEMBERS")
            elif matched:
                entry.update(status="NOT_APPLICABLE", reason="RATIO_MEMBERS_NOT_BOTH_SELECTED_OR_NUMERIC_RATIO_MISSING")
            else:
                entry.update(status="BLOCKED_BY_MISSING_DATA", reason="REFERENCED_RATIO_EVIDENCE_NOT_FOUND")
        else:
            entry.update(status="CONSUMED", numeric_effect="NONE_WITHOUT_EXPLICIT_NUMERIC_IMPLICATION",
                         solver_effect="WARNING_PROVENANCE_AND_CONFIDENCE", reason="SEMANTIC_REFERENCE_PRESERVED_WITHOUT_INVENTED_NUMBER")
        if cid:
            seen.add(cid)
        ledger.append(entry)

    relation_records = [interpret_relation(rel, ratio_records) for rel in architecture.get("relation_assessment", [])
                        if not rel.get("members") or set(rel.get("members", [])).issubset(selected)]
    for rel in relation_records:
        semantic_type = {"NEGATIVE_RELATION": "OVERPOWER_AVOIDANCE", "RATIO_DEPENDENT": "RATIO_DEPENDENT_OBJECTIVE",
                         "CONDITIONAL_SUPPORT": "CONDITIONAL_RELATION", "UNKNOWN_RELATION": "UNKNOWN_RELATION_NO_POSITIVE_CLAIM"}.get(rel["relation_class"])
        if semantic_type:
            soft.append({"constraint_id": f"REL-{rel.get('source_interaction_id')}", "type": semantic_type,
                         "members": rel["members"], "source_refs": rel["evidence_refs"],
                         "numeric_effect": "NONE_UNLESS_EXPLICIT_EVIDENCE", "interpretation": rel["interpretation"]})
        if rel["interpretation"] in {"NEGATIVE_NO_THRESHOLD", "RATIO_DEPENDENT_NO_RATIO", "CONDITIONAL_NO_NUMERIC_CONDITION", "UNKNOWN_RELATION"}:
            warnings.append(f"RELATION_WITHOUT_NUMERIC_BASIS:{rel.get('source_interaction_id')}")
        if rel.get("numeric_constraint") and rel["numeric_constraint"].get("type") == "NEGATIVE_THRESHOLD":
            soft.append({"constraint_id": f"REL-NUMERIC-{rel['source_interaction_id']}", "type": "NEGATIVE_THRESHOLD",
                         "members": rel["members"], "threshold": rel["numeric_constraint"]["threshold"],
                         "source_refs": rel["evidence_refs"]})

    risk_records = []
    for risk in architecture.get("architecture_risks", []):
        record = {"risk_ref": risk.get("risk_ref"), "risk_type": risk.get("risk_type") or risk.get("type"),
                  "public_risk_code": risk.get("public_risk_code"),
                  "applies_to": risk.get("applies_to", []), "evidence_refs": risk.get("evidence_refs", []),
                  "dimensions": risk.get("dimensions", []), "severity": risk.get("severity"),
                  "detail": risk.get("detail"), "input_evidence_refs": risk.get("input_evidence_refs", []),
                  "reference_status": risk.get("reference_status", "NOT_RECORDED"),
                  "adoption_status": risk.get("adoption_status"),
                  "reason_code": risk.get("reason_code"), "review_ids": risk.get("review_ids", []),
                  "effect": "WARNING_AND_ASSESSMENT_REVIEW", "numeric_threshold_generated": False}
        risk_records.append(record)
        warnings.append(f"ARCHITECTURE_RISK:{record['risk_type']}:{record['risk_ref'] or 'REFERENCE_NOT_RECORDED'}")
    return {"hard_constraints": hard, "soft_objectives": soft, "dose_conversion_records": dose_records,
            "ratio_records": ratio_records, "relation_numeric_interpretations": relation_records,
            "constraint_consumption_ledger": ledger, "architecture_risk_consumption": risk_records,
            "warnings": sorted(set(warnings)), "silently_ignored_architecture_constraints": 0}
