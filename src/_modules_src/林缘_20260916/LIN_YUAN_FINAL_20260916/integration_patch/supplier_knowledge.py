"""Evidence-preserving Knowledge projection into a supplier's research universe."""
from __future__ import annotations
import copy
import re


def exact_name(value):
    # Preserve stereochemistry, signs, locants, parentheses and Greek letters.
    return re.sub(r'\s+', ' ', str(value or '').strip().casefold())


def knowledge_snapshot(conn):
    names = ('canonical_identities', 'material_character_v4_1', 'material_role_claims',
             'material_dose_observations', 'dose_knowledge_v4', 'pair_interactions',
             'pair_ratio_observations', 'formula_ingredients', 'formulas', 'evidence', 'sources')
    conn.row_factory = __import__('sqlite3').Row
    return {name: [dict(row) for row in conn.execute('SELECT * FROM ' + name)] for name in names}


def exact_bridge(item, knowledge):
    if item.get('identity_status') != 'VERIFIED': return None
    identity = item.get('identity', {})
    names = {exact_name(identity.get('name'))}
    names.update(exact_name(x) for x in item.get('verified_exact_synonyms', []))
    names.discard(''); names.discard('unknown')
    # A source-name identity is safe for research linkage when the supplier's
    # verified catalog name matches exactly. It remains PARTIAL and never
    # implies chemical equivalence or production authority.
    matches = [x for x in knowledge['canonical_identities'] if exact_name(x['preferred_name']) in names
               and x['identity_type'] != 'UNRESOLVED_CANONICAL_REFERENCE']
    if len(matches) != 1: return None
    row = matches[0]
    return {'supplier_material_id': item['supplier_material_id'], 'canonical_material_id': row['canonical_identity_id'],
            'knowledge_identity_name': row['preferred_name'], 'knowledge_identity_status': row['identity_status'],
            'bridge_status': 'RESEARCH_GRADE_EXACT_IDENTITY',
            'match_basis': 'VERIFIED_CAS_EXACT_PUBLIC_SYNONYM' if exact_name(row['preferred_name']) != exact_name(identity.get('name')) else 'VERIFIED_IDENTITY_EXACT_NAME',
            'identity_evidence_refs': item.get('identity_evidence_refs', item.get('evidence_refs', [])),
            'production_authority': False,
            'knowledge_scope': 'SOURCE_NAME_ONLY' if row.get('identity_type') == 'SOURCE_NAME_IDENTITY' else 'CANONICAL_IDENTITY'}


def material_knowledge(cid, knowledge):
    if not cid: return {}
    result = {}
    for table in ('material_character_v4_1', 'material_role_claims', 'material_dose_observations', 'dose_knowledge_v4'):
        result[table] = [x for x in knowledge[table] if x['material_id'] == cid]
    result['pair_interactions'] = [x for x in knowledge['pair_interactions'] if cid in (x['material_a'], x['material_b'])]
    result['pair_ratio_observations'] = [x for x in knowledge['pair_ratio_observations'] if cid in (x['material_a'], x['material_b'])]
    result['formula_observations'] = []
    formulas = {x['formula_id']: x for x in knowledge['formulas']}
    for row in knowledge['formula_ingredients']:
        if row['canonical_identity_id'] != cid: continue
        formula = formulas.get(row['formula_id'], {})
        result['formula_observations'].append({**row, 'formula_context': formula,
            'dose_semantics': 'HISTORICAL_FORMULA_OBSERVATION',
            'active_basis_known': row.get('dilution_state') == 'NEAT' and row.get('unit') in {'g/100g', 'mass_percent', 'parts_by_mass', 'parts_by_weight'},
            'evidence_type': 'EXISTING_KNOWLEDGE_EVIDENCE'})
    return result


def project_handoff(handoff, candidates):
    """Attach material evidence using LY ids, retaining original global references.

    Context-only and unknown dilution observations reach the basis gate intact;
    they do not become neat active percentages just because numbers exist.
    """
    allowed = {x['supplier_material_id'] for x in candidates}
    canonical_to_supplier = {}
    for c in candidates:
        bridge = c.get('research_bridge') or {}
        if bridge: canonical_to_supplier.setdefault(bridge['canonical_material_id'], []).append(c['supplier_material_id'])
    observations = {'dose_evidence': [], 'ratio_evidence': []}
    interactions = []
    seen = set()
    for candidate in candidates:
        mid = candidate['supplier_material_id']
        knowledge = candidate.get('supplier_material_intelligence', {}).get('professional_knowledge', {})
        for table, idfield in (('material_dose_observations', 'dose_observation_id'), ('dose_knowledge_v4', 'dose_knowledge_id')):
            for row in knowledge.get(table, []):
                ref = f"{row[idfield]}:{mid}"; payload = {**row, 'material_id': mid, 'source_material_id': row['material_id']}
                observations['dose_evidence'].append({'observation_id': ref, 'raw_payload': payload,
                    'evidence_refs': [row['evidence_id']], 'dose_semantics': 'HISTORICAL_OBSERVATION', 'prescriptive': False, 'safety_limit': False})
        for row in knowledge.get('formula_observations', []):
            f = row['formula_context']; ref = f"FORMULA-USE:{row['formula_id']}:{row['line_no']}:{mid}"
            raw = {'material_id': mid, 'source_material_id': row['canonical_identity_id'],
                   'dose_value': row.get('normalized_percentage'), 'dose_unit': 'mass_percent' if row.get('unit') in {'g/100g', 'parts_by_mass', 'parts_by_weight'} else row.get('unit'),
                   'application_context': f.get('name') or row['formula_id'], 'dilution_state': row.get('dilution_state'),
                   'preparation_context': 'SOURCE_EXPLICIT_NEAT' if row['active_basis_known'] else 'UNKNOWN_SOURCE_DILUTION',
                   'source_amount': row.get('amount'), 'source_unit': row.get('unit'),
                   'formula_basis': 'CANONICAL_CONCENTRATE_W_W_100' if row['active_basis_known'] else 'UNKNOWN'}
            observations['dose_evidence'].append({'observation_id': ref, 'raw_payload': raw, 'evidence_refs': [f['evidence_id']] if f.get('evidence_id') else [],
                'dose_semantics': 'HISTORICAL_FORMULA_OBSERVATION', 'prescriptive': False, 'safety_limit': False})
        for table, destination, idfield in (('pair_interactions', interactions, 'interaction_id'), ('pair_ratio_observations', observations['ratio_evidence'], 'ratio_observation_id')):
            for row in knowledge.get(table, []):
                members = [canonical_to_supplier.get(row[k], []) for k in ('material_a', 'material_b')]
                if any(len(x) != 1 for x in members): continue
                key = (table, row[idfield])
                if key in seen: continue
                seen.add(key)
                raw = {**row, 'source_material_a': row['material_a'], 'source_material_b': row['material_b'], 'material_a': members[0][0], 'material_b': members[1][0]}
                entry = {'evidence_refs': [row['evidence_id']], 'source_identity_bridge': 'RESEARCH_EXACT'}
                if table == 'pair_interactions': entry.update(object_id=row[idfield], payload=raw)
                else:
                    # Observed headspace/food ratios are context only, not perfume mass ratios.
                    context = str(row.get('formula_context', '')).casefold()
                    compatible = not any(x in context for x in ('vapor', 'headspace', 'tea', 'chili', 'olfactometer', 'threshold'))
                    entry.update(observation_id=row[idfield], raw_payload=raw if compatible else {**raw, 'ratio_a_to_b': None}, ratio_semantics='OBSERVED_RATIO', prescriptive=False)
                destination.append(entry)
    handoff.setdefault('observational_constraints', {}).update(observations)
    handoff['supported_interactions'] = interactions
    handoff['supplier_knowledge_projection'] = {'allowed_supplier_material_ids': sorted(allowed),
        'dose_observation_count': len(observations['dose_evidence']), 'ratio_observation_count': len(observations['ratio_evidence']),
        'interaction_count': len(interactions), 'production_authority': False}
    return handoff
