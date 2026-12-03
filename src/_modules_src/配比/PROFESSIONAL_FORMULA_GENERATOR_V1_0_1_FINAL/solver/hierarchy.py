"""Two-stage system/accord then within-system allocation."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

TOTAL = Decimal("100")
PRIMARY_ORDER = ["CORE_ACCORD", "SUPPORTING_ACCORD_1", "SUPPORTING_ACCORD_2", "SUPPORTING_ACCORD_3",
                 "LIFT_SYSTEM", "BODY_SYSTEM", "BRIDGE_SYSTEM", "DIFFUSION_SYSTEM", "TEXTURE_SYSTEM",
                 "CONTRAST_SYSTEM", "BASE_SUPPORT", "FIXATION_SUPPORT", "TRACE_EFFECTS", "UNASSIGNED_SYSTEM"]


def architecture_memberships(architecture: dict[str, Any], material_ids: list[str]) -> dict[str, list[str]]:
    result = {mid: [] for mid in material_ids}
    for mid in architecture.get("core_accord", {}).get("members", []):
        if mid in result: result[mid].append("CORE_ACCORD")
    for index, accord in enumerate(architecture.get("supporting_accords", []), 1):
        for mid in accord.get("members", []):
            if mid in result: result[mid].append(f"SUPPORTING_ACCORD_{index}")
    for key in ["lift_system", "body_system", "bridge_system", "diffusion_system", "texture_system",
                "contrast_system", "base_support", "fixation_support", "trace_effects"]:
        for mid in architecture.get(key, {}).get("members", []):
            if mid in result: result[mid].append(key.upper())
    return result


def _primary(memberships: list[str]) -> str:
    if not memberships:
        return "UNASSIGNED_SYSTEM"
    rank = {name: index for index, name in enumerate(PRIMARY_ORDER)}
    return min(memberships, key=lambda name: (rank.get(name, len(rank)), name))


def hierarchical_targets(architecture: dict[str, Any], raw_targets: dict[str, Decimal]) -> tuple[dict[str, Decimal], dict[str, Any]]:
    memberships = architecture_memberships(architecture, sorted(raw_targets))
    primary = {mid: _primary(memberships[mid]) for mid in raw_targets}
    group_weights: dict[str, Decimal] = {}
    for mid, value in raw_targets.items():
        group_weights[primary[mid]] = group_weights.get(primary[mid], Decimal("0")) + value
    grand = sum(group_weights.values())
    system_allocations = {group: group_weights[group] / grand * TOTAL for group in sorted(group_weights)}
    last_system = sorted(system_allocations)[-1]
    system_allocations[last_system] += TOTAL - sum(system_allocations.values())
    within, final = {}, {}
    for group in sorted(group_weights):
        members = sorted(mid for mid in raw_targets if primary[mid] == group)
        local_total = sum(raw_targets[mid] for mid in members)
        within[group] = []
        for mid in members:
            share = raw_targets[mid] / local_total
            amount = system_allocations[group] * share
            final[mid] = amount
            within[group].append({"material_id": mid, "within_system_fraction": str(share), "percentage": str(amount)})
    last_material = sorted(final)[-1]
    material_residual = TOTAL - sum(final.values())
    final[last_material] += material_residual
    for allocations in within.values():
        for allocation in allocations:
            if allocation["material_id"] == last_material:
                allocation["percentage"] = str(final[last_material])
    shared = [{"material_id": mid, "primary_system": primary[mid],
               "secondary_system_contributions": [x for x in memberships[mid] if x != primary[mid]],
               "resolution": "COUNTED_ONCE_IN_PRIMARY_SYSTEM; SECONDARY_MEMBERSHIPS_RETAINED_FOR_PROVENANCE"}
              for mid in sorted(raw_targets) if len(memberships[mid]) > 1]
    report = {"allocation_policy_version": "1.0.1", "stage_1": "SYSTEM_AND_ACCORD_ALLOCATION",
              "stage_2": "WITHIN_PRIMARY_SYSTEM_MATERIAL_ALLOCATION",
              "system_allocations": [{"system": group, "percentage": str(system_allocations[group])} for group in sorted(system_allocations)],
              "within_system_allocations": within, "shared_membership_resolution": shared,
              "final_material_allocations": [{"material_id": mid, "percentage": str(final[mid])} for mid in sorted(final)],
              "system_total": str(sum(system_allocations.values())), "unique_material_total": str(sum(final.values())),
              "double_counted_materials": []}
    return final, report
