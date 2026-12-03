"""Dose unit, basis and context compatibility gate V1."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

FORMULA_BASIS = "CANONICAL_CONCENTRATE_W_W_100"
MASS_PERCENT_UNITS = {"mass%", "mass_percent", "mass percent", "wt%", "wt.%", "weight%", "weight %", "% w/w", "g/100g"}
PARTS_100_UNITS = {"parts/100", "parts / 100", "part/100", "parts per 100"}
CONTEXT_ONLY_MARKERS = {"hot plate", "aluminum foil", "headspace", "skin", "heated", "temperature"}
DILUTION_MARKERS = {"dilut", "solution", "in dpg", "in ethanol", "% diluted", "liquid paraffin", "intermediate binary"}


def _first(raw: dict[str, Any], *names: str):
    for name in names:
        if raw.get(name) is not None:
            return raw[name]
    return None


def classify_dose_evidence(observation: dict[str, Any]) -> dict[str, Any]:
    raw = observation.get("raw_payload") or {}
    value = _first(raw, "dose_value", "value", "percentage", "dose")
    unit_value = _first(raw, "unit", "dose_unit")
    unit = str(unit_value).strip().lower() if unit_value is not None else None
    denominator = _first(raw, "denominator", "formula_total_g", "total_mass_g")
    raw_basis = _first(raw, "formula_basis", "basis")
    application = _first(raw, "application_context", "formula_context")
    preparation = raw.get("preparation_context")
    measurement = raw.get("measurement_context")
    contexts = [x for x in [application, preparation, measurement] if x]
    context_text = " | ".join(str(x) for x in contexts).lower()
    status, rule_id, converted, reason = "NON_CONVERTIBLE", None, None, "NO_EXPLICIT_CONVERSION_RULE"
    if value is None:
        status, reason = "NON_CONVERTIBLE", "MISSING_NUMERIC_VALUE"
    elif unit is None or not unit:
        status, reason = "AMBIGUOUS_UNIT", "MISSING_UNIT"
    elif any(marker in context_text for marker in CONTEXT_ONLY_MARKERS):
        status, reason = "CONTEXT_ONLY", "MEASUREMENT_CONTEXT_IS_NOT_FORMULA_PERCENTAGE"
    elif any(marker in context_text for marker in DILUTION_MARKERS) and raw_basis != FORMULA_BASIS:
        status, reason = "NON_CONVERTIBLE", "DILUTION_OR_INTERMEDIATE_CONTEXT_REQUIRES_EXPLICIT_CONVERSION"
    elif not contexts:
        status, reason = "MISSING_CONTEXT", "APPLICATION_PREPARATION_AND_MEASUREMENT_CONTEXT_MISSING"
    elif unit in MASS_PERCENT_UNITS:
        if raw_basis == FORMULA_BASIS:
            status, rule_id, converted, reason = "DIRECTLY_COMPATIBLE", "DIRECT_CANONICAL_MASS_PERCENT_V1", str(value), "EXPLICIT_CANONICAL_W_W_BASIS"
        elif unit == "g/100g" and raw.get("canonical_concentrate") is True:
            status, rule_id, converted, reason = "CONVERTIBLE_WITH_EXPLICIT_RULE", "GRAMS_PER_100G_CANONICAL_V1", str(value), "EXPLICIT_100G_CANONICAL_DENOMINATOR"
        else:
            status, reason = "MISSING_BASIS", "MASS_PERCENT_REQUIRES_EXPLICIT_CANONICAL_FORMULA_BASIS"
    elif unit in PARTS_100_UNITS:
        if denominator in {100, 100.0, "100", "100.0"} and raw_basis == FORMULA_BASIS:
            status, rule_id, converted, reason = "CONVERTIBLE_WITH_EXPLICIT_RULE", "PARTS_PER_100_CANONICAL_V1", str(value), "EXPLICIT_PARTS_DENOMINATOR_AND_CANONICAL_BASIS"
        else:
            status, reason = "MISSING_BASIS", "PARTS_PER_100_REQUIRES_EXPLICIT_DENOMINATOR_AND_CANONICAL_BASIS"
    elif unit in {"g", "gram", "grams"}:
        total = _first(raw, "formula_total_g", "total_mass_g")
        if total is not None and Decimal(str(total)) > 0 and raw_basis == FORMULA_BASIS:
            converted = str(Decimal(str(value)) / Decimal(str(total)) * Decimal("100"))
            status, rule_id, reason = "CONVERTIBLE_WITH_EXPLICIT_RULE", "GRAMS_OVER_EXPLICIT_CANONICAL_TOTAL_V1", "EXPLICIT_TOTAL_MASS_AND_CANONICAL_BASIS"
        else:
            status, reason = "NON_CONVERTIBLE", "GRAMS_REQUIRE_EXPLICIT_TOTAL_MASS_AND_CANONICAL_BASIS"
    elif unit in {"%", "percent", "percent as reported"}:
        status, reason = "AMBIGUOUS_UNIT", "PERCENT_WITHOUT_MASS_BASIS_IS_AMBIGUOUS"
    elif "dilut" in unit or "solution" in unit:
        status, reason = "NON_CONVERTIBLE", "DILUTION_STRENGTH_IS_NOT_CANONICAL_FORMULA_PERCENTAGE"
    else:
        status, reason = "AMBIGUOUS_UNIT", "UNIT_HAS_NO_APPROVED_CANONICAL_CONVERSION_RULE"
    return {
        "observation_id": observation.get("observation_id"), "evidence_ref": list(observation.get("evidence_refs", [])),
        "evidence_type": observation.get("dose_semantics", "UNKNOWN"), "raw_value": value, "raw_unit": unit_value,
        "raw_context": {"application_context": application, "preparation_context": preparation, "measurement_context": measurement},
        "raw_basis": raw_basis, "denominator": denominator, "conversion_status": status,
        "conversion_rule_id": rule_id, "converted_value": converted,
        "converted_basis": FORMULA_BASIS if converted is not None else None,
        "convertibility": status in {"DIRECTLY_COMPATIBLE", "CONVERTIBLE_WITH_EXPLICIT_RULE"}, "reason": reason,
        "safety_limit": bool(observation.get("safety_limit")), "prescriptive": bool(observation.get("prescriptive")),
    }
