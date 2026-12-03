from __future__ import annotations
import json, sys, re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from runtime_integration.lin_yuan_runtime import LinYuanRuntime, DIMENSIONS

P=json.loads((ROOT/'data/LIN_YUAN_473_SENSORY_PROFILES.json').read_text(encoding='utf-8'))
MI=json.loads((ROOT/'data/material_intelligence.json').read_text(encoding='utf-8'))
POOL=json.loads((ROOT/'data/LIN_YUAN_FORMULA_RESEARCH_POOL.json').read_text(encoding='utf-8'))
profiles=P['profiles']; records=MI['records']
errors=[]; warnings=[]
def check(cond,msg):
    if not cond: errors.append(msg)

check(len(profiles)==473,'catalog must contain exactly 473 profiles')
check(set(profiles)==set(records),'profile/material_intelligence SKU sets differ')
for mid,p in profiles.items():
    vec=p.get('feeling_24d') or {}
    check(set(vec)==set(DIMENSIONS),f'{mid}: not exactly 24D')
    for d,v in vec.items():
        if v.get('value')=='UNKNOWN':
            check(v.get('score') is None,f'{mid}/{d}: UNKNOWN must have null score')
        else:
            check(v.get('value') in {'LOW','MEDIUM','HIGH'},f'{mid}/{d}: invalid band {v.get("value")}')
            check(isinstance(v.get('score'),(int,float)),f'{mid}/{d}: known value missing numeric score')
    check(bool(p.get('evidence_provenance')),f'{mid}: missing evidence_provenance')
    check(any(x.get('source_id')==f'LIN_YUAN_CATALOG:{mid}' for x in p.get('evidence_provenance',[])),f'{mid}: missing exact supplier SKU catalog anchor')
    check(p.get('production_status')=='REVIEW_REQUIRED',f'{mid}: production must remain REVIEW_REQUIRED')
    if p.get('product_type')=='FIXED_OIL_OR_CARRIER':
        check(p.get('feeling_match_eligible') is False,f'{mid}: functional/carrier must not enter active Feeling matching')
        check(p.get('supplier_scoped_formula_search_eligible') is False,f'{mid}: functional/carrier must not enter Formula research pool')
    if p.get('canonical_identity_status')=='CONFLICT':
        check(p.get('supplier_scoped_formula_search_eligible') is False,f'{mid}: identity conflict must block Formula')
    if p.get('formula_research_status')=='BLOCKED_SUPPLIER_IDENTITY_INSUFFICIENT':
        check(p.get('supplier_scoped_formula_search_eligible') is False,f'{mid}: insufficient supplier identity must block Formula')
    if p.get('research_evidence_tier')=='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE':
        check(p.get('sensory_confidence')=='LOW',f'{mid}: name-only research inference must stay LOW confidence')
    if p.get('canonical_identity_status')!='VERIFIED':
        desc=(p.get('sensory_character_description_zh') or '').lower()
        check('derived from the verified identity' not in desc,f'{mid}: prose falsely claims verified identity')

rt=LinYuanRuntime(ROOT, library='LIN_YUAN_473_SENSORY_PROFILES.json')
formula=rt.formula_research_materials
functional=rt.functional_materials
context=rt.context_materials
check(len(formula)==P['summary']['supplier_scoped_formula_research_eligible'],f'formula research pool summary mismatch: {len(formula)}')
check(len(functional)==P['summary']['functional_or_carrier_excluded_from_active_matching'],f'functional pool summary mismatch: {len(functional)}')
check(len(context)==P['summary']['hydrosol_or_extract_context_only'],f'context pool summary mismatch: {len(context)}')
check(not (set(formula)&set(functional)),'formula and functional pools overlap')
check(all(profiles[m].get('product_type') in {'AROMA_CHEMICAL','ESSENTIAL_OIL','TRADE_OR_BOTANICAL'} for m in formula),'formula pool contains non-active material class')
check(any(profiles[m].get('canonical_identity_status')=='UNRESOLVED' for m in formula),'supplier-scoped research pool failed to admit any unresolved canonical identity')
check(len(POOL.get('records',[]))==len(formula),'formula pool export count mismatch')

# Regression against the previous audit: propylene glycol / carriers must not pollute active sensory results.
q={'softness':'HIGH','intimacy':'HIGH'}
active=rt.match(q,mode='formula_research',limit=100)
check(all(x['supplier_material_id'] not in functional for x in active),'functional material leaked into active formula matcher')
check(all(x.get('production_eligible') is False for x in active),'research matcher returned production-eligible item')
# Sensory mode must also exclude FUNCTIONAL_ONLY rows by feeling_match_eligible policy.
sens=rt.match(q,mode='sensory',limit=200)
check(all(x['supplier_material_id'] not in functional for x in sens),'functional material leaked into active sensory matcher')

# Provenance quality counts.
material_specific=0; supplier_name_only=0
for p in profiles.values():
    if p.get('research_evidence_tier')=='MATERIAL_SPECIFIC_PUBLIC_MONOGRAPH': material_specific+=1
    if p.get('research_evidence_tier')=='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE': supplier_name_only+=1
check(material_specific>=90,f'expected >=90 material-specific public monograph/odor profiles, got {material_specific}')
check(all(profiles[m].get('research_evidence_tier')!='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE' for m in formula),'supplier-name-only profile leaked into Formula Search')
check(P['summary'].get('supplier_name_only_formula_candidates')==0,'summary must report zero supplier-name-only Formula candidates')
check(profiles['LY-0378'].get('supplier_scoped_formula_search_eligible') is False,'Birch Oil ambiguity must block Formula')
check(all(v.get('value')=='UNKNOWN' for v in profiles['LY-0378']['feeling_24d'].values()),'Birch Oil must not retain a guessed tar/wintergreen 24D profile')
check(profiles['LY-0404'].get('research_identity','').lower().startswith('zanthoxylum'),'LY-0404 should be corrected to Sichuan pepper/Zanthoxylum research identity')
check(profiles['LY-0391'].get('callable_scope')=='FUNCTIONAL_ONLY','Safflower oil should be functional/fixed oil, not active fragrance')
check(supplier_name_only<=40,f'name-only research profiles unexpectedly high after v4: {supplier_name_only}')

result={
 'status':'PASS' if not errors else 'FAIL',
 'errors':errors,
 'warnings':warnings,
 'counts':{
   'catalog':len(profiles),'formula_research':len(formula),'active_sensory':len(rt.sensory_materials),
   'functional':len(functional),'context':len(context),'material_specific_public_monograph':material_specific,
   'supplier_name_only_low_confidence':supplier_name_only,
   'supplier_name_only_formula_candidates':sum(profiles[m].get('research_evidence_tier')=='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE' for m in formula),
   'v4_public_odor_or_aroma':sum(p.get('research_evidence_tier')=='MATERIAL_SPECIFIC_PUBLIC_ODOR_OR_AROMA' for p in profiles.values()),
   'v4_public_composition_inference':sum(p.get('research_evidence_tier')=='MATERIAL_SPECIFIC_COMPOSITION_PLUS_PROFESSIONAL_INFERENCE' for p in profiles.values()),
 },
 'sample_match_top5':[{k:x[k] for k in ('supplier_material_id','supplier_catalog_name','canonical_identity_status','research_evidence_tier','retrieval_score')} for x in active[:5]],
}
print(json.dumps(result,ensure_ascii=False,indent=2))
if errors: raise SystemExit(1)
