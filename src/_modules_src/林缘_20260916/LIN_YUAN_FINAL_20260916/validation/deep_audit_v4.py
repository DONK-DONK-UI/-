from __future__ import annotations
import json,re,hashlib
from pathlib import Path
from collections import Counter
ROOT=Path(__file__).resolve().parents[1]
P=json.loads((ROOT/'data/LIN_YUAN_473_SENSORY_PROFILES.json').read_text(encoding='utf-8'))
MI=json.loads((ROOT/'data/material_intelligence.json').read_text(encoding='utf-8'))
POOL=json.loads((ROOT/'data/LIN_YUAN_FORMULA_RESEARCH_POOL.json').read_text(encoding='utf-8'))
profiles=P['profiles']; records=MI['records']
errors=[]; warnings=[]
def ck(c,m):
    if not c: errors.append(m)
approved_formula_tiers={
 'DIRECT_SUPPLIER_OR_PACKAGED_ODOR','EXACT_PUBLIC_IDENTITY_PLUS_PROFESSIONAL_INFERENCE','MATERIAL_SPECIFIC_PUBLIC_MONOGRAPH',
 'MATERIAL_SPECIFIC_PUBLIC_ODOR_OR_AROMA','MATERIAL_SPECIFIC_COMPOSITION_PLUS_PROFESSIONAL_INFERENCE'
}
ck(len(profiles)==473,'not 473 profiles')
ck(set(profiles)==set(records),'SKU set mismatch')
for mid,p in profiles.items():
    ck(p.get('supplier_material_id')==mid,f'{mid}: supplier_material_id mismatch')
    prov=p.get('evidence_provenance') or []
    ck(any(x.get('source_id')==f'LIN_YUAN_CATALOG:{mid}' for x in prov),f'{mid}: no exact catalog anchor')
    ck(p.get('production_eligible') is False,f'{mid}: production eligible unexpectedly')
    ck(p.get('production_status')=='REVIEW_REQUIRED',f'{mid}: production status not review')
    ck(p.get('as_supplied_status')=='REVIEW_REQUIRED',f'{mid}: as-supplied status not review')
    ck(p.get('safety_status')=='REVIEW_REQUIRED',f'{mid}: safety status not review')
    vec=p.get('feeling_24d') or {}
    ck(len(vec)==24,f'{mid}: not 24D')
    for d,v in vec.items():
        if v.get('value')=='UNKNOWN': ck(v.get('score') is None,f'{mid}/{d}: unknown has numeric score')
    if p.get('supplier_scoped_formula_search_eligible'):
        ck(p.get('callable_scope')=='RESEARCH_FORMULA_AND_SENSORY',f'{mid}: formula eligible wrong scope')
        ck(p.get('research_evidence_tier') in approved_formula_tiers,f'{mid}: weak/unapproved evidence tier in formula pool')
        ck(p.get('research_evidence_tier')!='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE',f'{mid}: name-only in formula')
        ck(p.get('product_type') not in {'FIXED_OIL_OR_CARRIER','HYDROSOL_OR_EXTRACT'},f'{mid}: functional/context in formula')
        ck(p.get('canonical_identity_status')!='CONFLICT',f'{mid}: conflict in formula')
        ck(any(v.get('value') in {'LOW','MEDIUM','HIGH'} for v in vec.values()),f'{mid}: formula candidate has no mapped feeling')
    if p.get('research_evidence_tier') in {'MATERIAL_SPECIFIC_PUBLIC_ODOR_OR_AROMA','MATERIAL_SPECIFIC_COMPOSITION_PLUS_PROFESSIONAL_INFERENCE'}:
        exact=[x for x in prov if str(x.get('evidence_kind','')).startswith('MATERIAL_SPECIFIC_PUBLIC')]
        ck(bool(exact),f'{mid}: v4 material-specific tier lacks exact source provenance')
        ck(all(str(x.get('url','')).startswith('http') for x in exact),f'{mid}: v4 exact source lacks URL')

formula={m for m,p in profiles.items() if p.get('supplier_scoped_formula_search_eligible') and p.get('callable_scope')=='RESEARCH_FORMULA_AND_SENSORY' and p.get('canonical_identity_status')!='CONFLICT'}
ck(len(formula)==369,f'formula pool expected 369 got {len(formula)}')
ck(len(POOL.get('records',[]))==369,'exported formula pool count mismatch')
ck({x['supplier_material_id'] for x in POOL['records']}==formula,'formula pool SKU set mismatch')
ck(sum(p.get('callable_scope')=='FUNCTIONAL_ONLY' for p in profiles.values())==61,'functional count mismatch')
ck(sum(p.get('callable_scope')=='SENSORY_CONTEXT_ONLY' for p in profiles.values())==18,'context count mismatch')
ck(sum(p.get('callable_scope')=='SENSORY_REVIEW_ONLY' for p in profiles.values())==25,'review-only count mismatch')
ck(sum(p.get('research_evidence_tier')=='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE' and p.get('supplier_scoped_formula_search_eligible') for p in profiles.values())==0,'name-only formula candidate exists')
ck(profiles['LY-0378']['feeling_match_eligible'] is False and all(v['value']=='UNKNOWN' for v in profiles['LY-0378']['feeling_24d'].values()),'Birch ambiguity regression')
ck(profiles['LY-0404'].get('research_identity','').startswith('Zanthoxylum bungeanum'),'Sichuan pepper correction missing')
ck(profiles['LY-0391'].get('product_type')=='FIXED_OIL_OR_CARRIER' and profiles['LY-0391'].get('supplier_scoped_formula_search_eligible') is False,'Safflower regression')
# Ensure current formula_search_eligible alias in MI agrees with v4 supplier-scoped gate.
ck(all(bool(records[m].get('formula_search_eligible'))==bool(profiles[m].get('supplier_scoped_formula_search_eligible')) for m in profiles),'material_intelligence formula alias mismatch')
# No obvious secret tokens in text files.
secret_hits=[]
pat=re.compile(r'(sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY)',re.I)
for f in ROOT.rglob('*'):
    if f.is_file() and f.suffix.lower() in {'.json','.md','.py','.txt','.csv'}:
        try:s=f.read_text(encoding='utf-8',errors='ignore')
        except Exception:continue
        if pat.search(s): secret_hits.append(str(f.relative_to(ROOT)))
ck(not secret_hits,f'credential-like strings found: {secret_hits[:5]}')
result={'status':'PASS' if not errors else 'FAIL','errors':errors,'warnings':warnings,'counts':{
 'catalog':473,'formula_research':len(formula),'feeling_match_eligible':sum(p.get('feeling_match_eligible') is True for p in profiles.values()),
 'functional':61,'context':18,'review_only':25,'name_only_formula':0,
 'v4_material_specific_public':sum(p.get('research_evidence_tier') in {'MATERIAL_SPECIFIC_PUBLIC_ODOR_OR_AROMA','MATERIAL_SPECIFIC_COMPOSITION_PLUS_PROFESSIONAL_INFERENCE'} for p in profiles.values()),
},'evidence_tiers':dict(Counter(p.get('research_evidence_tier') for p in profiles.values()))}
print(json.dumps(result,ensure_ascii=False,indent=2))
if errors: raise SystemExit(1)
