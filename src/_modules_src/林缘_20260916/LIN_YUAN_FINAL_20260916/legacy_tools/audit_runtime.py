"""Reproduce real-data feasibility and composition, without paid provider calls."""
from collections import Counter
from itertools import combinations
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT / 'perfumer_core'
sys.path.insert(0, str(CORE / 'src'))

from sunshine_perfumery_runtime.generative import DeterministicMockAdapter
from sunshine_perfumery_runtime.orchestrator import PipelineConfig, run_perfumery_pipeline
from sunshine_perfumery_runtime.utils import file_hash
from sunshine_perfumery_runtime.lin_yuan_intelligence import load_lin_yuan_intelligence, summarize as summarize_intelligence


CASES = {
    'A_FOREST': ('Cold wet quiet forest, moss and earth, green, low sweetness.', {'coolness':'HIGH','wetness':'HIGH','calmness':'HIGH','greenness':'HIGH','earthiness':'HIGH','sweetness':'LOW'}),
    'B_DESSERT': ('Sweet strawberry cream dessert, warm soft vanilla and bright.', {'sweetness':'HIGH','warmth':'HIGH','softness':'HIGH','richness':'HIGH','brightness':'HIGH'}),
    'C_OFFICE': ('Clean cool intimate office, low sweetness, no cream or vanilla.', {'freshness':'HIGH','coolness':'HIGH','intimacy':'HIGH','sweetness':'LOW','richness':'LOW','airiness':'HIGH'}),
    'D_WOODY_NIGHT': ('Warm rich woody night, dense, enveloping, strong presence.', {'warmth':'HIGH','richness':'HIGH','woodiness':'HIGH','density':'HIGH','darkness':'HIGH'}),
}


def physical_olfactory_validation():
    """Verify Feeling refs resolve only to clause-scoped sensory evidence.

    Physical Description is a valid source section, but only its extracted
    odor clause may flow into Feeling.  This audit checks the actual refs used
    by every capability and reports any ref whose underlying evidence is not
    sensory-scoped.  Appearance/state/solubility words are checked in the
    extracted quote; source_quote may still retain the original mixed sentence
    for traceability.
    """
    intelligence = load_lin_yuan_intelligence(CORE / 'vendor' / 'frozen')
    physical_tokens = (
        # ``orange`` is intentionally not treated as a physical-color leak:
        # in odor evidence it commonly occurs in descriptors such as
        # ``orange peel`` or ``floral-orange odour``.  The parser has already
        # clause-scoped these quotes to the odor text.
        'colour', 'color', 'yellow', 'white', 'pale', 'solid',
        'liquid', 'crystal', 'crystalline', 'powder', 'density',
        'solubility', 'soluble', 'flash point', 'melting point',
        'physical state',
    )
    checked = 0
    leaked = []
    for mid, item in intelligence.get('records', {}).items():
        evidence = {x.get('ref'): x for x in item.get('olfactory_evidence', []) if x.get('ref')}
        for dim, capability in (item.get('feeling_capabilities') or {}).items():
            for ref in capability.get('evidence_refs', []):
                checked += 1
                source = evidence.get(ref)
                if not source or source.get('sensory_scope') not in {'ODOR', 'FLAVOR_DESCRIPTOR_WITH_FRAGRANCE_USE'}:
                    leaked.append({'supplier_material_id': mid, 'dimension': dim, 'evidence_ref': ref, 'reason': 'NON_SENSORY_SCOPE'})
                    continue
                quote = str(source.get('quote') or '').casefold()
                hits = [token for token in physical_tokens if token in quote]
                if hits:
                    leaked.append({'supplier_material_id': mid, 'dimension': dim, 'evidence_ref': ref, 'physical_terms': hits, 'quote': source.get('quote')})
    return {
        'status': 'PASS' if not leaked else 'FAIL',
        'capability_evidence_refs_checked': checked,
        'physical_description_to_feeling_leak_count': len(leaked),
        'leaks': leaked,
        'policy': 'PHYSICAL_DESCRIPTION_CLAUSE_SCOPED_ODOR_ONLY',
    }


def supplier_audit():
    inventory_path = CORE / 'vendor/frozen/lin_yuan/inventory/master_inventory.json'
    identity_path = CORE / 'vendor/frozen/lin_yuan/identity/identity_index.json'
    inventory = json.loads(inventory_path.read_text(encoding='utf-8'))['records']
    identities = {r['material_id']: r for r in json.loads(identity_path.read_text(encoding='utf-8'))['records']}
    database = CORE / 'vendor/frozen/knowledge_system/database/perfumery_knowledge_core_v4_7_1.sqlite3'
    with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True) as conn:
        knowledge = list(conn.execute('SELECT canonical_identity_id, preferred_name, identity_status FROM canonical_identities'))
    names = {}
    for mid, name, status in knowledge:
        names.setdefault(name.strip().casefold(), []).append({'knowledge_material_id': mid, 'knowledge_identity_status': status})
    queue = []
    for item in inventory:
        identity = identities.get(item['supplier_material_id'], {}).get('canonical_identity', {})
        matches = names.get(identity.get('name', '').strip().casefold(), [])
        conflict = item['identity_status'] != identity.get('identity_status') or len(identity.get('cas_candidates', [])) > 1
        category = 'D_CONFLICT' if conflict else 'B_REVIEW_CANDIDATE' if matches else 'C_MISSING_DATA'
        queue.append({'supplier_material_id': item['supplier_material_id'], 'category': category,
            'catalog_identity_status': identity.get('identity_status', 'UNRESOLVED'), 'catalog_identity': identity,
            'knowledge_review_candidates': matches, 'match_basis': 'EXACT_NAME_REVIEW_ONLY' if matches else None,
            'formula_eligible': False, 'missing': ['VERIFIED_KE_TO_CANONICAL_CROSSWALK','VERIFIED_SUPPLIER_SKU_MAPPING','CONCENTRATION','SUPPLIED_FORM','CARRIER_OR_SOLVENT','CURRENT_SPECIFICATION'],
            'source': {'inventory_sha256': file_hash(inventory_path), 'identity_index_sha256': file_hash(identity_path),
                       'source_file': item['source_file'], 'locator': item['catalog_location']}})
    intelligence = load_lin_yuan_intelligence(CORE / 'vendor' / 'frozen')
    intelligence_summary = summarize_intelligence(intelligence)
    # Priority is driven by the same evidence and identity gates used by the
    # real supplier candidate chain.  Keep the older disposition count in the
    # report for compatibility, but do not let it masquerade as a callable
    # Sensory Intelligence candidate count.
    legacy_eligible = [r for r in intelligence['records'].values() if r.get('formula_search_eligible') is True]
    eligible = [r for r in intelligence['records'].values()
                if r.get('feeling_match_eligible') is True
                and r.get('supplier_scoped_formula_search_eligible') is True
                and r.get('identity_status') == 'VERIFIED']
    for rank, item in enumerate(sorted(eligible, key=lambda x: (-len(x['feeling_capabilities']), -len(x['olfactory_descriptors']), x['supplier_material_id'])), 1):
        item['supplier_data_priority'] = 'P0' if rank <= 30 else 'P1' if rank <= 80 else 'P2'
    return {'inventory_count': len(inventory), 'catalog_verified_identity_count': sum(r['catalog_identity_status']=='VERIFIED' for r in queue),
            'authoritative_crosswalk_count': len(json.loads((CORE/'config/identity_crosswalk.json').read_text())['mappings']),
            'authoritative_supplier_mapping_count': len(json.loads((CORE/'config/supplier_mappings.json').read_text())['mappings']),
            'automatically_verified_count': 0, 'review_queue_count': len(queue), 'review_categories': dict(Counter(r['category'] for r in queue)),
            'legacy_formula_search_eligible_count': len(legacy_eligible),
            'sensory_feeling_match_eligible_count': sum(r.get('feeling_match_eligible') is True for r in intelligence['records'].values()),
            'sensory_formula_search_eligible_count': len(eligible),
            'material_intelligence': intelligence_summary, 'supplier_data_priority_queue': [
                {'supplier_material_id': r['supplier_material_id'], 'name': r['identity'].get('name'), 'priority': r.get('supplier_data_priority','P2'),
                 'missing': ['concentration','form','carrier','COA','SDS','batch','current_specification','IFRA']} for r in sorted(eligible, key=lambda x: (x.get('supplier_data_priority','P2'), x['supplier_material_id']))], 'review_queue': queue}


def run_case(name, text, feeling):
    result = run_perfumery_pipeline({'input_id':name,'input_type':'TEXT','content':text}, PipelineConfig(), provider=DeterministicMockAdapter(feeling))
    ingredients = {r.get('supplier_material_id', r['canonical_material_id']): r['percentage_w_w'] for r in result['canonical_formula']['ingredients']}
    return {'case': name, 'input': text, 'provider': 'DETERMINISTIC_TEST_FIXTURE_NOT_LIVE_INTERPRETATION', 'feeling': result.get('feeling',{}).get('dimensions', feeling),
        'knowledge_candidate_ids': [r['material_id'] for r in result['knowledge'].get('material_candidates', [])],
        'allowed_pool_count': result['supplier_constraint']['allowed_pool_count'],
        'supplier_candidates': result['supplier_constraint']['candidate_pool_count'], 'ingredients': ingredients,
        'supplier_validity': bool(ingredients) and all(str(r.get('supplier_material_id','')).startswith('LY-') for r in result['canonical_formula']['ingredients']),
        'research_bridge_count': result['supplier_constraint'].get('research_bridge_count', 0),
        'formula_status': result['canonical_formula'].get('candidate_status'),
        'formula_detail': [{'supplier_material_id': i.get('supplier_material_id'), 'material_name': i.get('material_name'),
            'percentage_w_w': i.get('percentage_w_w'), 'numeric_basis': i.get('numeric_basis'),
            'numeric_confidence': i.get('numeric_confidence'),
            'dose_evidence_refs': i.get('dose_evidence_refs') or i.get('dose_constraint_refs',[]),
            'potency_evidence_refs': i.get('potency_evidence_refs', []),
            'historical_formula_observation_refs': i.get('historical_formula_observation_refs', []),
            'feeling_evidence_refs': i.get('feeling_evidence_refs', []),
            'formula_structural_role': i.get('formula_structural_role'), 'formula_functional_role': i.get('formula_functional_role')}
            for i in result['canonical_formula'].get('ingredients',[])],
        'architecture': {'status': result.get('architecture',{}).get('architecture_status'),
            'selected_materials': [{'supplier_material_id': x.get('supplier_material_id'), 'material_name': x.get('material_name'),
                'structural_role': x.get('formula_structural_role'), 'functional_role': x.get('formula_functional_role'),
                'participation': x.get('formula_participation_level')} for x in result.get('architecture',{}).get('selected_materials',[])]},
        'numeric_plausibility': result.get('numeric_plausibility',{}), 'block_reason': result['contract_status']['formula'].get('errors', []),
        'production_ready': result['production_status']['production_ready']}


def main():
    output = ROOT / '.verification'
    output.mkdir(exist_ok=True)
    supplier = supplier_audit()
    review = CORE/'vendor/frozen/lin_yuan/review'
    review.mkdir(parents=True, exist_ok=True)
    review_export = review/'review_queue.json'
    review_export.parent.mkdir(parents=True, exist_ok=True)
    review_export.write_text(json.dumps({
        'schema_version': 'lin-yuan-review-queue-v1',
        'supplier': 'LIN_YUAN',
        'generated_by': 'tools/audit_runtime.py',
        'authority_status': 'PENDING_AUTHORIZED_REVIEW',
        'summary': {k: v for k, v in supplier.items() if k != 'review_queue'},
        'records': supplier['review_queue'],
    }, ensure_ascii=False, indent=2), encoding='utf-8')
    matrix = [run_case(name, *values) for name, values in CASES.items()]
    sensitivity = [run_case(f'{dimension}_{band}', 'Controlled one-dimensional fixture', {dimension:band})
                   for dimension in ('sweetness','coolness','warmth','wetness','dryness','airiness','density','intimacy','distance','greenness','woodiness','brightness','darkness','calmness','tension')
                   for band in ('LOW','MEDIUM','HIGH')]
    comparisons = [{'cases':[a['case'],b['case']], 'ingredient_set_difference': sorted(set(a['ingredients']) ^ set(b['ingredients'])),
                    'percentage_l1_difference': sum(abs(float(a['ingredients'].get(k,0))-float(b['ingredients'].get(k,0))) for k in set(a['ingredients']) | set(b['ingredients'])),
                    'comparable': bool(a['ingredients'] and b['ingredients'])} for a,b in combinations(matrix,2)]
    report = {'supplier':supplier, 'review_queue_export': str(review_export.relative_to(ROOT)), 'behavior':matrix, 'sensitivity':sensitivity,
              'sensitivity_summary': {
                  'total': len(sensitivity),
                  'non_empty_formula_cases': sum(bool(item.get('ingredients')) for item in sensitivity),
                  'coverage_blocked_cases': sum(not bool(item.get('ingredients')) for item in sensitivity),
                  'policy': 'UNKNOWN or unmapped supplier dimensions block unsupported one-dimensional fixtures; no LOW imputation is used',
              },
              'comparisons':comparisons, 'physical_olfactory_validation': physical_olfactory_validation(), 'live_ai_calls':0}
    (output/'runtime_evidence.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    public_report = {**report, 'supplier': {k:v for k,v in supplier.items() if k != 'review_queue'}}
    (CORE/'validation/current_runtime_evidence.json').write_text(json.dumps(public_report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in supplier.items() if k!='review_queue'},ensure_ascii=True))
    print(json.dumps({'cases':len(matrix),'sensitivity_cases':len(sensitivity),'formulas':sum(bool(x['ingredients']) for x in matrix),'output':str(output/'runtime_evidence.json')}))


if __name__ == '__main__':
    main()
