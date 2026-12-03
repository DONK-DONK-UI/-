"""Prevent any validator failure from coexisting with FORMULA_READY."""

from __future__ import annotations


def reconcile_candidate_status(mode: str, validation: dict) -> str:
    if validation.get("status") == "PASS":
        return "FORMULA_READY" if mode == "STRICT_PRODUCTION" else "FORMULA_RESEARCH_ONLY"
    errors = validation.get("errors", [])
    hard = any(error.startswith("HARD_") or error in {"TOTAL_INVALID", "ARCHITECTURE_MEMBERSHIP_VIOLATED"} for error in errors)
    return "CONSTRAINT_INFEASIBLE" if hard else "NUMERIC_EVIDENCE_INSUFFICIENT"
