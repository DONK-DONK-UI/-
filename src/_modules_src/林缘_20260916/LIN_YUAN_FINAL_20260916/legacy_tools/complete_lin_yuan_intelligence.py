"""Rebuild all 473 dispositions from packaged, traceable material evidence."""
from __future__ import annotations
import json, re
from collections import defaultdict
from pathlib import Path
from sunshine_perfumery_runtime.frozen import FrozenModules
from sunshine_perfumery_runtime.lin_yuan_intelligence import normalize_completion, summarize
from sunshine_perfumery_runtime.supplier_knowledge import knowledge_snapshot, exact_bridge, material_knowledge, exact_name

ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT/'perfumer_core/vendor/frozen'
LY = VENDOR/'lin_yuan'
EVIDENCE = LY/'evidence'

def read(path, default=None):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default

def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')

def contains(text, word):
    return bool(re.search(r'(?<![a-z])'+re.escape(word)+r'(?![a-z])', text.casefold()))

def sensory_facts(public):
    """Return only traceable sensory clauses, never a mixed physical sentence.

    PubChem sometimes puts a physical description and an odor description in
    the same field, for example ``"Light yellow solid ... pleasant odor of
    vanilla"``.  The old parser admitted the complete sentence, which let
    ``light``, ``solid`` and ``dense`` become Feeling evidence.  Physical
    Description is therefore split into clauses and only the clause containing
    an actual odor/aroma/fragrance/smell phrase is retained.  ``odorless`` is
    explicitly non-evidence.
    """
    def odor_clauses(quote):
        text = re.sub(r'\s+', ' ', str(quote or '')).strip()
        if not text or re.search(r'\bodou?rless\b|\bwithout\s+(?:an?\s+)?odor\b', text, re.I):
            # Do not let an ``odorless`` mention turn a physical description
            # into a positive odor fact.  A later positive clause, if present,
            # is still considered below.
            if not re.search(r'\b(?:odor|odour|aroma|fragrance|smell|scent)\b', text, re.I):
                return []
        parts = [p.strip(' \t,') for p in re.split(r'[.;]|\s+;\s*', text) if p.strip()]
        out = []
        pattern = re.compile(r'\b(?:odor|odour|aroma|fragrance|smell|scent)\b', re.I)
        for part in parts:
            match = pattern.search(part)
            if not match or re.search(r'\bodou?rless\b', part, re.I):
                continue
            # Start at the odor-bearing connective when one exists, avoiding
            # preceding colour/phase/density/solubility clauses.
            prefix = part[:match.start()]
            starts = [m.start() for m in re.finditer(r'\b(?:with|has|have|having|is|are|of)\b', prefix, re.I)]
            start = starts[-1] if starts else 0
            clause = part[start:].strip(' ,:-')
            # When a physical state appears before the odor noun, anchor the
            # clause after that state.  This handles comma/slash prose such as
            # ``white crystals, powerful ... odour`` and ``liquid/fatty odour``
            # without allowing colour, phase or density words into Feeling.
            state = list(re.finditer(r'\b(?:solid|liquid|oil|powder|crystal(?:line)?|crystals|mass|granules?|material)\b', clause, re.I))
            if state and state[-1].start() < match.start():
                clause = clause[state[-1].end():].strip(' ,/:-')
                if clause.lower().startswith(('with ', 'has ', 'have ', 'having ')):
                    clause = clause.strip()
            # PubChem supplier prose also uses ``physical/odor`` and
            # ``white crystals, odor descriptors`` layouts.  Remove only the
            # leading physical presentation, preserving the actual descriptor
            # list immediately before the odor noun.
            if '/' in clause[:match.start() + 1]:
                clause = clause.rsplit('/', 1)[-1].strip(' ,:-')
            clause = re.sub(
                r'^(?:(?:clear|transparent|opaque|colourless|colorless|white|off-white|pale|light|dark|yellow|yellowish|beige|amber|straw-colou?red|green-yellow|brown)(?:\s+|\s+to\s+|[-/]))*'
                r'(?:slightly\s+|very\s+)?(?:viscous\s+|mobile\s+|oily\s+|fine\s+|needle\s+like\s+)*'
                r'(?:solid|liquid|oil|powder|crystal(?:line)?|crystals|mass|granules?|material)s?\s*[,/:-]\s*',
                '', clause, flags=re.I,
            )
            # Strip source bracket annotations; they are provenance, not odor.
            clause = re.sub(r'\s*\[[^\]]+\]\s*$', '', clause).strip(' ,:-')
            if clause and not re.fullmatch(r'(?:with|has|have|having|is|are)\s+(?:an?\s+)?odor', clause, re.I):
                out.append(clause)
        return list(dict.fromkeys(out))

    result = []
    fragrance = any('Fragrances' in x['heading'] for x in public.get('facts', []))
    for i, fact in enumerate(public.get('facts', [])):
        heading, quote = fact['heading'], fact['quote']
        if heading.endswith('/Odor'):
            clauses = [str(quote).strip()] if not re.search(r'\bodou?rless\b', str(quote), re.I) else []
            scope = 'ODOR'
        elif heading.endswith('/Physical Description'):
            clauses = odor_clauses(quote)
            scope = 'ODOR'
        elif heading.endswith('/FEMA Flavor Profile') and fragrance:
            clauses = [str(quote).strip()]
            scope = 'FLAVOR_DESCRIPTOR_WITH_FRAGRANCE_USE'
        else:
            clauses, scope = [], None
        for n, clause in enumerate(clauses):
            if clause:
                result.append({**fact, 'quote': clause,
                               'ref': f"PUBCHEM:{public['cid']}:FACT:{i}:CLAUSE:{n}",
                               'sensory_scope': scope,
                               'source_quote': quote if clause != quote else None})
    return result

def capabilities(facts, rules):
    caps = {}
    for rule in rules:
        matched=[x for x in facts if any(contains(x['quote'],token) for token in rule['source_descriptors'])]
        if not matched: continue
        dim=rule['target_dimension']; direct=rule['mapping_type']=='DIRECT_EVIDENCE'
        quotes=' '.join(x['quote'] for x in matched).lower()
        value='HIGH' if any(contains(quotes,w) for w in ('strong','powerful','intense','pronounced','penetrating')) else 'LOW' if any(contains(quotes,w) for w in ('faint','slight','mild','subtle')) else rule['default_band']
        confidence=rule['confidence'] if all(x['sensory_scope']=='ODOR' for x in matched) else 'LOW'
        item={'value':value,'confidence':confidence,'evidence_type':'DIRECT_EVIDENCE' if direct else 'DERIVED_PROFESSIONAL_INFERENCE','evidence_refs':[x['ref'] for x in matched],'rule_id':rule['rule_id'],'rationale':rule['rule_rationale']}
        if dim not in caps or direct: caps[dim]=item
    return caps

def professional_fields(item):
    facts=item['olfactory_evidence']; text=' '.join(x['quote'] for x in facts).casefold(); ke=item['professional_knowledge']
    roles=list(ke.get('material_role_claims',[])); fallback=[]
    for words,role in [(('fresh','citrus','green'),'LIFT'),(('floral','rose','jasmine'),'BODY'),(('wood','woody','musk','balsamic'),'BASE_SUPPORT'),(('creamy','buttery','vanilla','sweet'),'TEXTURE')]:
        if any(contains(text,w) for w in words): fallback.append(role)
    strength='VERY_STRONG' if any(contains(text,w) for w in ('powerful','penetrating','pungent','extremely strong')) else 'STRONG' if contains(text,'strong') else 'LOW' if any(contains(text,w) for w in ('faint','weak','mild')) else 'UNKNOWN'
    if strength=='VERY_STRONG': fallback.append('TRACE_EFFECT')
    for role in fallback:
        roles.append({'role':role,'confidence':'LOW','evidence_type':'DERIVED_PROFESSIONAL_INFERENCE','evidence_refs':[x['ref'] for x in facts],'basis':'ODOR_LANGUAGE_FALLBACK_NOT_PROFESSIONAL_ROLE_FACT'})
    item['perfumery_roles']=roles; item['strength']=strength
    item['strength_evidence']=[x for x in facts if any(contains(x['quote'],w) for w in ('powerful','penetrating','strong','weak','faint','mild','pungent'))]
    item['diffusion']='DIFFUSIVE' if any(contains(text,w) for w in ('diffusive','diffusion')) else 'UNKNOWN'
    item['persistence']='TENACIOUS' if any(contains(text,w) for w in ('tenacious','persistent','long lasting')) else 'UNKNOWN'
    item['temporal_position']='BASE' if 'base note' in text else 'TOP' if 'top note' in text else 'HEART' if 'heart note' in text else 'UNKNOWN'
    item['temporal_evidence']=[x for x in facts if any(w in x['quote'].casefold() for w in ('base note','top note','heart note','tenacious','persistent'))]
    item['dose_behavior']='OBSERVATIONS_AVAILABLE' if ke.get('formula_observations') or ke.get('material_dose_observations') or ke.get('dose_knowledge_v4') else 'UNKNOWN'
    item['interaction']='CONTEXTUAL_KNOWLEDGE' if ke.get('pair_interactions') else 'UNKNOWN'

def professional_numeric_evidence(item):
    """Project only source-labelled numeric knowledge; never invent a dose.

    Historical formula amounts are kept as historical observations, not safety
    limits or recommendations.  They may be used later as a bounded soft prior
    only when the exact supplier material name is present in the source record.
    """
    ke = item.get('professional_knowledge', {}) or {}
    historical = []
    for row in ke.get('formula_observations', []):
        value = row.get('normalized_percentage')
        try: value = float(value)
        except (TypeError, ValueError): continue
        if not (value > 0 and value <= 100): continue
        formula = row.get('formula_context') or {}
        historical.append({
            'evidence_ref': f"FORMULA-USE:{row.get('formula_id')}:{row.get('line_no')}:{item.get('supplier_material_id')}",
            'evidence_id': row.get('evidence_id') or formula.get('evidence_id'),
            'formula_id': row.get('formula_id'), 'line_no': row.get('line_no'),
            'material_source_name': row.get('material_source_name'),
            'value': value, 'unit': row.get('unit'),
            'formula_context': formula.get('name') or formula.get('application') or row.get('formula_id'),
            'dilution_state': row.get('dilution_state'),
            'basis': 'HISTORICAL_FORMULA_OBSERVATION', 'prescriptive': False,
            'safety_limit': False,
        })
    dose = []
    for table, id_key, value_key, unit_key, basis in (
        ('material_dose_observations', 'dose_observation_id', 'dose_value', 'dose_unit', 'SOFT_DOSE_PRIOR'),
        ('dose_knowledge_v4', 'dose_knowledge_id', 'dose_value', 'unit', 'SOFT_DOSE_PRIOR'),
    ):
        for row in ke.get(table, []):
            value = row.get(value_key)
            try: value = float(value)
            except (TypeError, ValueError): continue
            if not (value > 0): continue
            unit = str(row.get(unit_key) or '')
            if not re.search(r'mass|wt|parts.?[/ ]?100|g/100g', unit, re.I):
                continue
            dose.append({'evidence_ref': row.get(id_key), 'evidence_id': row.get('evidence_id'),
                         'value': value, 'unit': unit, 'formula_id': row.get('formula_id'),
                         'formula_context': row.get('formula_context') or row.get('application_context'),
                         'basis': basis, 'prescriptive': False, 'safety_limit': False})
    potency = []
    for row in ke.get('material_role_claims', []):
        role = str(row.get('role') or '').upper(); effect = str(row.get('effect_dimension') or '')
        if role in {'TRACE_EFFECT', 'MODIFIER'} or re.search(r'powerful|strong|penetrat|impact', effect, re.I):
            potency.append({'evidence_ref': row.get('role_claim_id'), 'evidence_id': row.get('evidence_id'),
                            'role': role, 'effect_dimension': effect, 'dose_context': row.get('dose_context'),
                            'basis': 'POTENCY_PRIOR', 'prescriptive': False, 'safety_limit': False})
    values = [x['value'] for x in historical + dose]
    preferred = sorted(values)[len(values)//2] if values else None
    item['professional_numeric_evidence'] = {
        'historical_formula_observations': historical,
        'dose_observations': dose,
        'potency_evidence': potency,
        'preferred_historical_target': preferred,
        'evidence_refs': sorted({x.get('evidence_ref') for x in historical + dose + potency if x.get('evidence_ref')}),
        'policy': 'SOURCE_LABELLED_ONLY; HISTORICAL_OBSERVATION_IS_NOT_RECOMMENDATION_OR_SAFETY_LIMIT',
    }

def main():
    inventory=read(EVIDENCE/'original_master_inventory.json'); identity_index=read(EVIDENCE/'original_identity_index.json')
    identities={x['material_id']:x for x in identity_index['records']}; cache=read(EVIDENCE/'original_pubchem_cache.json',{})
    corrections={x['supplier_material_id']:x for x in read(EVIDENCE/'catalog_corrections.json',[])}
    fallback=read(LY/'evidence_pubchem_olfactory_enrichment.json',{})
    rules=read(EVIDENCE/'original_feeling/FEELING_INTERPRETATION_RULES.json')['rules']
    previous = read(LY/'material_intelligence.json', {}) or {}
    frozen=FrozenModules(VENDOR)
    try: knowledge=knowledge_snapshot(frozen.knowledge.conn)
    finally: frozen.close()
    records={}; cas_groups=defaultdict(list); forms={x['formula_id']:x for x in knowledge['formulas']}
    for row in inventory['records']:
        mid=row['supplier_material_id']; original=identities[mid]; ident=dict(original['canonical_identity'])
        profile=read(EVIDENCE/f'original_profiles/{mid}.json',{}); correction=corrections.get(mid)
        if correction and correction['identity_status']=='VERIFIED':
            ident.update(name=correction['name'],cas=correction['cas'],cas_candidates=[correction['cas']],identity_status='VERIFIED')
            row['supplier_product_name_normalized']=correction['catalog_name']; row['supplier_product_code']=correction['cas']
        status=ident['identity_status']; cas=ident.get('cas')
        if mid=='LY-0014': status='PROVISIONAL_REVIEW'  # L declaration versus non-stereospecific CAS
        if mid in {'LY-0297','LY-0473'}: status='CONFLICT'  # bilingual identity disagreement
        ident['identity_status']=status; row['identity_status']=status; original['canonical_identity']=ident
        cached=cache.get('cas:'+str(cas),{}); cid=correction.get('cid') if correction and correction.get('cid') else cached.get('property',{}).get('CID')
        public=read(EVIDENCE/f'public_compounds/{cid}.json',{})
        if not public and 'cas:'+str(cas) in fallback:
            old=fallback['cas:'+str(cas)]; public={'cid':old['cid'],'facts':[{'heading':p,'quote':q,'reference_number':n,'evidence_type':'DIRECT_EVIDENCE'} for p,q,n in old['facts']],'url':old['url']}
        facts=sensory_facts(public)
        for quote in profile.get('olfactory_profile',{}).get('source_descriptions',[]):
            facts.append({'quote':quote,'ref':f'EV-{mid[3:]}-ODOR','sensory_scope':'ODOR','evidence_type':'DIRECT_EVIDENCE','source':f'evidence/original_profiles/{mid}.json'})
        identity_refs=[f'EV-{mid[3:]}-CAT']+([f'PUBCHEM:{cid}:IDENTITY'] if cid else [])
        item={'supplier_material_id':mid,'supplier':'LIN_YUAN','catalog_name':row.get('supplier_product_name_normalized'),
              'identity':ident,'identity_status':status,'identity_confidence':'HIGH' if status=='VERIFIED' else 'LOW',
              'identity_evidence_refs':identity_refs,'verified_exact_synonyms':public.get('exact_synonyms',[]),
              'olfactory_evidence':facts,'olfactory_descriptors':sorted(set(x['quote'] for x in facts)),
              'feeling_capabilities':capabilities(facts,rules),'evidence_refs':sorted(set(identity_refs+[x['ref'] for x in facts])),
              'knowledge_coverage':'PARTIAL' if status=='VERIFIED' else 'UNKNOWN',
              'provenance':{'catalog_location':row['catalog_location'],'catalog_source':'evidence/catalog-page-1.png','profile':f'evidence/original_profiles/{mid}.json','public_source':public.get('url'),'correction':correction},
              'production_spec':{k:'UNKNOWN' for k in ('concentration','form','carrier','coa','sds','batch','current_specification','ifra')}}
        bridge=exact_bridge(item,knowledge); item['knowledge_identity_bridge']=bridge
        item['professional_knowledge']=material_knowledge(bridge['canonical_material_id'] if bridge else None,knowledge)
        names={exact_name(ident.get('name'))}|{exact_name(x) for x in item['verified_exact_synonyms']}
        if status=='VERIFIED':
            ke=item['professional_knowledge']; ke.setdefault('formula_observations',[]); existing={(x['formula_id'],x['line_no']) for x in ke['formula_observations']}
            for obs in knowledge['formula_ingredients']:
                if (obs['formula_id'],obs['line_no']) in existing or exact_name(obs['material_source_name']) not in names: continue
                ke['formula_observations'].append({**obs,'formula_context':forms.get(obs['formula_id'],{}),'evidence_type':'EXISTING_KNOWLEDGE_EVIDENCE','source_binding':'VERIFIED_IDENTITY_EXACT_SOURCE_NAME','active_basis_known':obs.get('dilution_state')=='NEAT' and obs.get('unit') in {'g/100g','parts_by_mass','parts_by_weight'}})
        professional_fields(item); professional_numeric_evidence(item); index=int(mid[3:])
        if 245<=index<=292: item['non_perfumery_reason']='CATALOG_FIXED_OIL_OR_BUTTER_CARRIER_SECTION_NOT_AN_ODORANT_IDENTITY'
        elif 299<=index<=316: item['identity_review_reason']='HYDROSOL_OR_EXTRACT_PRODUCT_IDENTITY_AND_COMPOSITION_NOT_RESOLVED'
        elif index>=317 and status!='VERIFIED': item['identity_review_reason']='BOTANICAL_OR_TRADE_PRODUCT_REQUIRES_SPECIES_EXTRACTION_AND_PRODUCT_IDENTITY; NO_UNIQUE_COMPOUND_EQUIVALENCE'
        elif status!='VERIFIED': item['identity_review_reason']='CATALOG_NAME_CAS_OR_STEREOCHEMISTRY_NOT_UNIQUELY_RECONCILED'
        if not facts: item['research_review_reason']=f"No admissible material-specific odor or perfumery evidence after catalog, profile, CAS cache ({cached.get('status','NO_SINGLE_CAS')}), public sensory sections and exact Knowledge search."
        item['reviewed_sources']=['catalog','original_profile','identity_index','CAS_cache','duplicate_index','Knowledge_exact_identity']+(['public_compound_record'] if public else [])
        if cas and cas!='UNKNOWN': cas_groups[cas].append(mid)
        records[mid]=item
    for group in cas_groups.values():
        for mid in group: records[mid]['same_cas_catalog_records']=[x for x in group if x!=mid]
    data=normalize_completion({'schema_version':'2.0.0','supplier':'LIN_YUAN','records':records},inventory,identity_index)
    # Explicit P0-1 audit: retain a machine-readable before/after list of
    # Feeling capabilities removed or changed by clause-level parsing.
    prior_audit = previous.get('feeling_evidence_repair_audit', {}) if isinstance(previous, dict) else {}
    deleted=list(prior_audit.get('deleted_capabilities', [])); modified=list(prior_audit.get('modified_capabilities', []))
    old_records = previous.get('records', {}) if isinstance(previous, dict) else {}
    for mid, item in records.items():
        old_caps = (old_records.get(mid) or {}).get('feeling_capabilities', {})
        new_caps = item.get('feeling_capabilities', {})
        for dim in sorted(set(old_caps) - set(new_caps)):
            change={'supplier_material_id': mid, 'material_name': item.get('identity', {}).get('name'),
                    'dimension': dim, 'old': old_caps.get(dim), 'new': None,
                    'reason': 'MIXED_PHYSICAL_DESCRIPTION_CLAUSE_EXCLUDED'}
            if not any(x['supplier_material_id']==mid and x['dimension']==dim for x in deleted): deleted.append(change)
        for dim in sorted(set(old_caps) & set(new_caps)):
            before, after = old_caps[dim], new_caps[dim]
            if (before.get('value'), before.get('confidence'), before.get('evidence_refs')) != (after.get('value'), after.get('confidence'), after.get('evidence_refs')):
                change={'supplier_material_id': mid, 'material_name': item.get('identity', {}).get('name'),
                        'dimension': dim, 'old': before, 'new': after,
                        'reason': 'ODOR_EVIDENCE_RESCOPED_TO_TRUE_ODOR_CLAUSE'}
                key=(mid,dim)
                existing=next((x for x in modified if (x['supplier_material_id'],x['dimension'])==key),None)
                if existing: existing['new']=after
                else: modified.append(change)
    repair_audit = {
        'schema_version': 'feeling-evidence-repair-v1',
        'parser_policy': 'PHYSICAL_DESCRIPTION_CLAUSE_SCOPED_ODOR_ONLY',
        'deleted_capability_count': len(deleted),
        'modified_capability_count': len(modified),
        'affected_material_count': len({x['supplier_material_id'] for x in deleted + modified}),
        'affected_materials': sorted({x['supplier_material_id'] for x in deleted + modified}),
        'before_counts': prior_audit.get('before_counts') or (summarize(normalize_completion(previous, inventory, identity_index)) if previous.get('records') else {}),
        'after_counts': summarize(data),
        'deleted_capabilities': deleted,
        'modified_capabilities': modified,
        'physical_terms_excluded': ['color', 'appearance', 'phase', 'physical_density', 'solubility', 'flash_point', 'melting_point', 'physical_state'],
    }
    data['feeling_evidence_repair_audit'] = repair_audit
    write(LY/'inventory/master_inventory.json',inventory);write(LY/'identity/identity_index.json',identity_index);write(LY/'material_intelligence.json',data)
    write(LY/'evidence/feeling_evidence_repair_report.json', repair_audit)
    summary=summarize(data)
    fields=['supplier_material_id','catalog_name','identity_status','completion_status','blockers','reviewed_sources','same_cas_catalog_records','evidence_refs','knowledge_coverage']
    report={'schema_version':'2.0.0','summary':summary,'status_counts':data['completion_statuses'],'coverage':data['coverage_matrix'],
            'evidence_policy':'No molecular-class-to-odor guesses. Public flavor descriptors require fragrance-use corroboration. All dose basis unknowns remain unknown.',
            'records':[{**{k:x.get(k) for k in fields},'name':x['identity']['name'],'cas':x['identity']['cas'],'reason':x.get('non_perfumery_reason') or x.get('identity_review_reason') or x.get('research_review_reason'),'production_review_fields':list(x['production_spec'])} for x in records.values()]}
    write(LY/'LIN_YUAN_MATERIAL_COMPLETION_REPORT.json',report);print(json.dumps(summary,ensure_ascii=False))

if __name__=='__main__': main()
