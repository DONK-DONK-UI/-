"""Evidence-gated relation-to-numeric interpretation."""

from __future__ import annotations

from typing import Any


def interpret_relation(relation: dict[str, Any], ratio_records: list[dict[str, Any]]) -> dict[str, Any]:
    members = relation.get("members", [])
    matched = [r for r in ratio_records if r.get("members") == members or r.get("members") == list(reversed(members))]
    cls = relation.get("normalized_relation_class", "UNKNOWN_RELATION")
    threshold = relation.get("numeric_threshold")
    numeric_condition = relation.get("numeric_condition")
    result = {"source_interaction_id": relation.get("source_interaction_id"), "members": members,
              "raw_relation": relation.get("raw_interaction_type"), "relation_class": cls,
              "evidence_refs": relation.get("evidence_refs", []), "numeric_constraint": None,
              "invented_ratio": False, "invented_threshold": False}
    if cls == "POSITIVE_SUPPORT":
        result.update({"interpretation": "POSITIVE_SUPPORT_WITH_NUMERIC_EVIDENCE" if matched else "POSITIVE_SUPPORT_NO_NUMERIC_EVIDENCE",
                       "reason": "EXPLICIT_RATIO_AVAILABLE" if matched else "NO_NUMERIC_EFFECT_WITHOUT_EVIDENCE"})
    elif cls == "NEGATIVE_RELATION":
        if threshold is not None:
            result.update({"interpretation": "NEGATIVE_WITH_THRESHOLD", "numeric_constraint": {"type": "NEGATIVE_THRESHOLD", "threshold": str(threshold)}, "reason": "EXPLICIT_ARCHITECTURE_THRESHOLD"})
        else:
            result.update({"interpretation": "NEGATIVE_NO_THRESHOLD", "reason": "SEMANTIC_WARNING_ONLY_NO_RATIO_OR_THRESHOLD_INVENTED"})
    elif cls == "RATIO_DEPENDENT":
        if matched:
            result.update({"interpretation": "RATIO_DEPENDENT_WITH_RATIO", "numeric_constraint": {"type": "RATIO_EVIDENCE_LINK", "constraint_ids": [r["constraint_id"] for r in matched]}, "reason": "EXPLICIT_RATIO_EVIDENCE_AVAILABLE"})
        else:
            result.update({"interpretation": "RATIO_DEPENDENT_NO_RATIO", "reason": "RATIO_IMPORTANCE_RECORDED_WITHOUT_TARGET_RATIO"})
    elif cls == "CONDITIONAL_SUPPORT":
        if numeric_condition is not None:
            result.update({"interpretation": "CONDITIONAL_WITH_NUMERIC_CONDITION", "numeric_constraint": {"type": "CONDITIONAL_NUMERIC", "condition": numeric_condition}, "reason": "EXPLICIT_NUMERIC_CONDITION"})
        else:
            result.update({"interpretation": "CONDITIONAL_NO_NUMERIC_CONDITION", "reason": "SEMANTIC_CONDITION_ONLY"})
    else:
        result.update({"interpretation": "UNKNOWN_RELATION", "reason": "UNKNOWN_IS_NOT_POSITIVE_OR_NUMERIC"})
    return result
