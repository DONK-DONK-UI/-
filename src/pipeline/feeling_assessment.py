"""Record support, not sensory achievement. No model calls or formula solving."""
from __future__ import annotations

from typing import Any, Mapping

POLICY_VERSION = 'STRUCTURAL_SUPPORT_V1'
KNOWN = {'LOW', 'MEDIUM', 'HIGH'}
PUBLIC_RISKS = {'FEELING_COVERAGE_GAP', 'FEELING_TARGET_CONFLICT',
                'MATERIAL_PROFILE_REFERENCE_GAP', 'MATERIAL_LABEL_PENDING_REVIEW',
                'POOL_EXHAUSTED_BEFORE_TARGET_COUNT', 'SENSORY_VECTORS_FROM_PUBLIC_REFERENCES'}


def assess_structure(arch: Mapping[str, Any], feeling: Mapping[str, str],
                     validation: Mapping[str, Any] | None) -> dict[str, Any]:
    """All HIGH targets are highlighted; no target is silently weakened.

    Numeric failure / zero support blocks NEW delivery. Gaps or conflicts
    downgrade to partial research support. Full support is never a smell claim.
    Missing historical validation remains NOT_RECORDED.
    """
    target = sorted(d for d, band in feeling.items() if band in KNOWN)
    prominent = sorted(d for d in target if feeling[d] == 'HIGH')
    materials = arch.get('selected_materials') or []
    code_by_id = {m['knowledge_material_id']: f'M-{i+1:02}' for i, m in enumerate(materials)}
    covered = sorted(set(target) & {d for m in materials for d in m.get('supports_dimensions', [])
        if not any(x.get('dimension') == d and x.get('used_for_feeling') is False
                   for x in m.get('dimension_assessment', []))})
    uncovered = sorted(set(target) - set(covered))
    conflicts = []
    for material in materials:
        code = code_by_id[material['knowledge_material_id']]
        for dimension in material.get('conflicts_dimensions') or []:
            if dimension not in target:
                continue
            detail = next((x for x in material.get('dimension_assessment', [])
                           if x.get('dimension') == dimension), {})
            if detail.get('used_for_feeling') is False:
                continue
            refs = detail.get('evidence_refs') or detail.get('evidence_provenance_ids') or []
            conflicts.append({'materialCode': code, 'dimension': dimension,
                              'targetBand': feeling[dimension],
                              'observedBand': detail.get('observed', 'UNKNOWN'),
                              'sourceRefs': [{'kind': 'MATERIAL_PROFILE', 'ref': code,
                                              'referenceStatus': 'RECORDED' if refs else 'MISSING_REFERENCE'}]})
    risks = []
    for risk in arch.get('architecture_risks') or []:
        risk_type = risk.get('risk_type') or risk.get('type')
        if risk_type not in PUBLIC_RISKS:
            continue
        refs = [{'kind': 'INPUT', 'ref': entry['source_id'], 'dimension': entry['dimension']}
                for entry in risk.get('input_evidence_refs', [])
                if entry.get('source_id') and entry.get('dimension') in target]
        refs += [{'kind': 'MATERIAL_PROFILE', 'ref': code_by_id[mid],
                  'referenceStatus': risk.get('reference_status', 'NOT_RECORDED')}
                 for mid in risk.get('applies_to', []) if mid in code_by_id]
        risks.append({'type': risk_type, 'code': risk.get('public_risk_code'), 'severity': risk.get('severity', 'MEDIUM'),
                      'dimensions': [d for d in risk.get('dimensions', []) if d in target],
                      'sourceRefs': refs, 'referenceStatus': risk.get('reference_status', 'NOT_RECORDED'),
                      **({'adoptionStatus': 'EVIDENCE_PENDING_REVIEW',
                          'reasonCode': 'DIMENSION_SPECIFIC_SUPPORT_NOT_ESTABLISHED'}
                         if risk_type == 'MATERIAL_LABEL_PENDING_REVIEW' else {})})
    validation = validation or {}
    numeric = validation.get('status')
    numeric = numeric if numeric in {'PASS', 'FAIL'} else 'NOT_RECORDED'
    if numeric == 'PASS' and any(value is False for value in (validation.get('checks') or {}).values()):
        numeric = 'FAIL'
    reasons = []
    if numeric == 'FAIL':
        reasons.append('NUMERIC_VALIDATION_FAILED')
    if not target or not covered:
        reasons.append('NO_SUPPORTED_TARGETS')
    if set(prominent) & set(uncovered):
        reasons.append('PROMINENT_TARGET_UNCOVERED')
    if uncovered:
        reasons.append('TARGET_UNCOVERED')
    if conflicts:
        reasons.append('SELECTED_MATERIAL_CONFLICT')
    if any(r['type'] == 'MATERIAL_LABEL_PENDING_REVIEW' for r in risks):
        reasons.append('MATERIAL_LABEL_PENDING_REVIEW')
    decision = ('BLOCKED' if numeric == 'FAIL' or not target or not covered else
                'REVIEW_REQUIRED' if numeric == 'NOT_RECORDED' else
                'PARTIAL_SUPPORT' if uncovered or conflicts else
                'REVIEW_REQUIRED' if any(r['type'] in {'MATERIAL_PROFILE_REFERENCE_GAP', 'MATERIAL_LABEL_PENDING_REVIEW'} for r in risks) else 'STRUCTURAL_SUPPORT')
    return {
        'schemaVersion': 'FORMULA_ASSESSMENT_V1', 'policyVersion': POLICY_VERSION,
        'numeric': {'status': numeric, 'scope': 'NUMERIC_AND_CONSTRAINTS',
                    'checks': {k: v for k, v in (validation.get('checks') or {}).items()
                               if k in {'architecture_membership', 'total_100', 'nonnegative',
                                        'identity_gate', 'hard_constraints', 'rounding'} and isinstance(v, bool)}},
        'structure': {'targetDimensions': target, 'coveredDimensions': covered,
                      'uncoveredDimensions': uncovered, 'prominentDimensions': prominent,
                      'uncoveredProminentDimensions': sorted(set(prominent) & set(uncovered)),
                      'unknownDimensions': sorted(d for d, band in feeling.items() if band == 'UNKNOWN'),
                      'targetCount': len(target), 'coveredCount': len(covered),
                      'meaning': 'RECORDED_STRUCTURAL_SUPPORT_ONLY'},
        'conflicts': conflicts, 'risks': risks,
        'physical': {'status': 'NOT_VALIDATED'},
        'decision': decision, 'reasonCodes': reasons,
        'sensoryAchievement': 'NOT_ESTABLISHED',
    }


def execution_audit(arch, result, runtime, task_id=None):
    """Private stage snapshots. Never attach this object to a user response."""
    import hashlib
    import json
    path = getattr(runtime, 'library_path', runtime.root / 'data' / runtime.library_file)
    raw = path.read_bytes()
    return {'schemaVersion': 'EXECUTION_AUDIT_V1', 'taskId': task_id,
            'materialLabelReviewSnapshot': getattr(runtime, 'adoption_review_snapshot', None),
            'librarySnapshot': {'file': runtime.library_file, 'sha256': hashlib.sha256(raw).hexdigest(),
                                'schemaVersion': json.loads(raw).get('schema_version')},
            'architectureRef': arch.get('architecture_id'),
            'selectionDiagnostics': arch.get('selection_diagnostics'),
            'candidateAssessment': arch.get('candidate_assessment'),
            'selectedMaterials': arch.get('selected_materials'),
            'architectureRisks': arch.get('architecture_risks'),
            'generatorValidation': result.get('validation'),
            'riskConsumption': (result.get('constraint_model') or {}).get('architecture_risk_consumption', []),
            'constraintLedger': (result.get('constraint_model') or {}).get('constraint_consumption_ledger', [])}
