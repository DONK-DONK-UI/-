"""Joint feasibility solver for total, bounds, exact ratios and ratio ranges."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

TOTAL = Decimal("100")
EPS = Decimal("0.000000000001")
KNOWN_HARD = {"TOTAL_EQUALS", "ARCHITECTURE_MEMBERSHIP", "NONNEGATIVE", "HARD_BOUND", "DOSE_BOUND",
              "HARD_RATIO", "RATIO", "HARD_RATIO_RANGE", "FORBIDDEN_COMBINATION"}


def _d(value: Any) -> Decimal:
    return Decimal(str(value))


def _bounded_project(targets: dict[str, Decimal], low: dict[str, Decimal], high: dict[str, Decimal], total: Decimal) -> dict[str, Decimal] | None:
    if sum(low.values()) > total + EPS or sum(high.values()) < total - EPS:
        return None
    target_sum = sum(targets.values())
    values = {key: min(high[key], max(low[key], targets[key] * total / target_sum)) for key in targets}
    for _ in range(200):
        delta = total - sum(values.values())
        if abs(delta) <= EPS:
            return values
        keys = [key for key in values if (delta > 0 and values[key] < high[key]) or (delta < 0 and values[key] > low[key])]
        if not keys:
            return None
        capacities = {key: (high[key] - values[key] if delta > 0 else values[key] - low[key]) for key in keys}
        capacity = sum(capacities.values())
        for key in keys:
            values[key] += delta * capacities[key] / capacity
            values[key] = min(high[key], max(low[key], values[key]))
    return None


def solve_joint_hard_constraints(targets: dict[str, Decimal], constraints: list[dict[str, Any]]) -> dict[str, Any]:
    ids = sorted(targets)
    low = {mid: Decimal("0.0001") for mid in ids}
    high = {mid: TOTAL for mid in ids}
    violations = []
    exact = []
    ranges = []
    for constraint in constraints:
        cid, typ, members = constraint.get("constraint_id"), constraint.get("type"), constraint.get("members", [])
        if not cid or typ not in KNOWN_HARD:
            violations.append({"constraint_ids": [cid] if cid else [], "reason": "INVALID_HARD_CONSTRAINT", "constraint": constraint})
            continue
        if typ in {"HARD_BOUND", "DOSE_BOUND"}:
            if not members or not set(members).issubset(ids):
                violations.append({"constraint_ids": [cid], "reason": "BOUND_MATERIAL_OUTSIDE_ARCHITECTURE"}); continue
            try:
                for mid in members:
                    if constraint.get("minimum") is not None: low[mid] = max(low[mid], _d(constraint["minimum"]))
                    if constraint.get("maximum") is not None: high[mid] = min(high[mid], _d(constraint["maximum"]))
                    if low[mid] > high[mid]: violations.append({"constraint_ids": [cid], "reason": "HARD_MINIMUM_EXCEEDS_MAXIMUM", "material_id": mid})
            except Exception:
                violations.append({"constraint_ids": [cid], "reason": "INVALID_HARD_BOUND"})
        elif typ in {"HARD_RATIO", "RATIO"}:
            try:
                ratio = _d(constraint.get("ratio"))
                if len(members) != 2 or not set(members).issubset(ids) or ratio <= 0: raise ValueError()
                exact.append((members[0], members[1], ratio, cid))
            except Exception:
                violations.append({"constraint_ids": [cid], "reason": "INVALID_OR_ZERO_DENOMINATOR_HARD_RATIO"})
        elif typ == "HARD_RATIO_RANGE":
            try:
                minimum, maximum = _d(constraint["ratio_min"]), _d(constraint["ratio_max"])
                if len(members) != 2 or not set(members).issubset(ids) or minimum <= 0 or minimum > maximum: raise ValueError()
                ranges.append((members[0], members[1], minimum, maximum, cid))
            except Exception:
                violations.append({"constraint_ids": [cid], "reason": "INVALID_HARD_RATIO_RANGE"})
        elif typ == "FORBIDDEN_COMBINATION" and set(members).issubset(ids):
            violations.append({"constraint_ids": [cid], "reason": "EXPLICIT_FORBIDDEN_COMBINATION_SELECTED"})
    if sum(low.values()) > TOTAL + EPS:
        violations.append({"constraint_ids": [c.get("constraint_id") for c in constraints if c.get("type") in {"HARD_BOUND", "DOSE_BOUND"}] + ["HC-TOTAL"], "reason": "SUM_OF_MINIMUMS_EXCEEDS_100"})
    if sum(high.values()) < TOTAL - EPS:
        violations.append({"constraint_ids": [c.get("constraint_id") for c in constraints if c.get("type") in {"HARD_BOUND", "DOSE_BOUND"}] + ["HC-TOTAL"], "reason": "SUM_OF_MAXIMUMS_BELOW_100"})
    if violations:
        return {"feasible": False, "violated_constraints": violations, "unsatisfied_core": sorted({x for v in violations for x in v["constraint_ids"] if x}), "values": None}

    exact_pairs = {(a, b) for a, b, _, _ in exact} | {(b, a) for a, b, _, _ in exact}
    for a, b, minimum, maximum, cid in ranges:
        if (a, b) not in exact_pairs:
            prior = targets[a] / targets[b]
            chosen = min(maximum, max(minimum, prior))
            exact.append((a, b, chosen, f"{cid}:SOLVER_RANGE_SELECTION"))

    graph = {mid: [] for mid in ids}
    for a, b, ratio, cid in exact:
        graph[a].append((b, Decimal("1") / ratio, cid))
        graph[b].append((a, ratio, cid))
    coefficients, component_by, components, conflict = {}, {}, [], None
    for root in ids:
        if root in coefficients: continue
        index = len(components); components.append([])
        coefficients[root] = Decimal("1"); component_by[root] = index
        stack = [(root, [])]
        while stack and conflict is None:
            current, path_ids = stack.pop(); components[index].append(current)
            for neighbor, factor, cid in graph[current]:
                expected = coefficients[current] * factor
                if neighbor in coefficients:
                    if abs(coefficients[neighbor] - expected) > EPS:
                        conflict = {"constraint_ids": sorted(set(path_ids + [cid] + [edge[2] for edge in graph[neighbor]])),
                                    "reason": "CONTRADICTORY_HARD_RATIO_EQUALITIES"}
                        break
                else:
                    coefficients[neighbor] = expected; component_by[neighbor] = index
                    stack.append((neighbor, path_ids + [cid]))
        if conflict: break
    if conflict:
        return {"feasible": False, "violated_constraints": [conflict], "unsatisfied_core": conflict["constraint_ids"], "values": None}

    component_targets, component_low, component_high = {}, {}, {}
    for index, members in enumerate(components):
        coeff_sum = sum(coefficients[mid] for mid in members)
        component_targets[str(index)] = sum(targets[mid] for mid in members)
        scalar_low = max(low[mid] / coefficients[mid] for mid in members)
        scalar_high = min(high[mid] / coefficients[mid] for mid in members)
        if scalar_low > scalar_high + EPS:
            cids = [cid for a, b, _, cid in exact if a in members or b in members]
            return {"feasible": False, "violated_constraints": [{"constraint_ids": sorted(set(cids)), "reason": "HARD_RATIO_CONFLICTS_WITH_HARD_BOUNDS"}], "unsatisfied_core": sorted(set(cids)), "values": None}
        component_low[str(index)] = scalar_low * coeff_sum
        component_high[str(index)] = scalar_high * coeff_sum
    totals = _bounded_project(component_targets, component_low, component_high, TOTAL)
    if totals is None:
        cids = [c.get("constraint_id") for c in constraints]
        return {"feasible": False, "violated_constraints": [{"constraint_ids": cids, "reason": "JOINT_TOTAL_RATIO_BOUND_MODEL_INFEASIBLE"}], "unsatisfied_core": sorted(set(cids)), "values": None}
    values = {}
    for index, members in enumerate(components):
        coeff_sum = sum(coefficients[mid] for mid in members)
        scalar = totals[str(index)] / coeff_sum
        for mid in members: values[mid] = coefficients[mid] * scalar
    range_violations = []
    for a, b, minimum, maximum, cid in ranges:
        actual = values[a] / values[b]
        if actual < minimum - EPS or actual > maximum + EPS:
            range_violations.append({"constraint_ids": [cid], "reason": "HARD_RATIO_RANGE_VIOLATED"})
    if range_violations:
        return {"feasible": False, "violated_constraints": range_violations, "unsatisfied_core": sorted({x for v in range_violations for x in v["constraint_ids"]}), "values": None}
    return {"feasible": True, "violated_constraints": [], "unsatisfied_core": [], "values": values,
            "joint_model": {"component_count": len(components), "exact_ratio_count": len(exact), "ratio_range_count": len(ranges), "silent_relaxation": False}}
