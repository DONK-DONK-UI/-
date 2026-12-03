"""Architecture ownership checks performed before numeric interpretation."""

from __future__ import annotations

from typing import Any


def validate_generation_input(request: dict[str, Any]) -> str | None:
    mode = request.get("generation_mode", "RESEARCH")
    if mode not in {"RESEARCH", "STRICT_PRODUCTION"}: return "UNSUPPORTED_GENERATION_MODE"
    selected = (request.get("architecture") or {}).get("selected_materials")
    if not isinstance(selected, list) or not selected: return "NO_SELECTED_MATERIALS"
    if any(m.get("selection_status") != "SELECTED" for m in selected): return "NON_SELECTED_ENTRY"
    ids = [m.get("knowledge_material_id") for m in selected]
    if None in ids or len(ids) != len(set(ids)): return "MISSING_OR_DUPLICATE_MATERIAL_ID"
    return None
