"""Confidence-weighted, signed 24D research matching; no formula amounts."""
from __future__ import annotations
import re

FEATURES = {
 'freshness':('fresh','citrus','lemon','green'), 'coolness':('cool','mint','menthol','camphor'),
 'warmth':('warm','spicy','clove','balsamic','vanilla'), 'wetness':('wet','watery','aquatic','melon','cucumber','dewy'),
 'dryness':('dry','woody','cedar','resinous'), 'transparency':('transparent','airy','light','fresh'),
 'opacity':('heavy','dense','full-bodied'), 'airiness':('airy','light','fresh'), 'density':('dense','rich','heavy','musk','balsamic'),
 'softness':('soft','creamy','buttery','musk','powdery'), 'sharpness':('sharp','pungent','penetrating','phenolic'),
 'brightness':('bright','citrus','lemon','fresh'), 'darkness':('dark','earthy','smoke','woody','musk'),
 'greenness':('green','grass','leaf','herbaceous','pine'), 'floral':('floral','rose','jasmine','lily','violet'),
 'woodiness':('woody','wood','cedar','sandalwood','pine'), 'earthiness':('earthy','earth','moss','musty'),
 'sweetness':('sweet','sweetish','vanilla','caramel','berry','strawberry','fruit','fruity'),
 'calmness':('soft','mild','lavender','woody','rose'), 'tension':('sharp','pungent','spicy','phenolic','smoke'),
 'intimacy':('soft','faint','mild','musk','balsamic'), 'distance':('diffusive','penetrating','radiant','fresh'),
 'openness':('airy','fresh','green','citrus'), 'richness':('rich','balsamic','sweet','creamy','woody'),
}
WORDS = {'草莓':'strawberry','奶油':'cream','香草':'vanilla','木质':'woody','森林':'forest','湿土':'earthy','苔藓':'moss',
 '青绿':'green','干净':'clean','清冷':'cool','贴肤':'intimate','浓郁':'dense','温暖':'warm','冷':'cool','湿':'wet','安静':'calm','低甜':'low sweet'}
FAMILIES = {'cream':('cream','creamy','buttery','milk','dairy'),'vanilla':('vanilla','vanillic','vanillin'),
 'strawberry':('strawberry','berry'),'woody':('wood','woody','sandalwood','cedar'),
 'forest':('wood','woody','pine','green','earthy','moss'), 'earthy':('earthy','earth','moss','musty'),
 'green':('green','grass','herbaceous','leaf'),'musk':('musk','musky','animalic'),
 'sweet':('sweet','sweetish','vanilla','caramel'),'clean':('fresh','light','floral'),
 'cool':('cool','mint','menthol'), 'wet':('wet','watery','aquatic','melon','cucumber'),
 'citrus':('citrus','lemon','lime','bergamot','orange','mandarin','tangerine','grapefruit'),
 'floral':('floral','flower','rose','jasmine','violet','muguet','ylang','osmanthus','neroli'),
 'fruity':('fruit','fruity','peach','apricot','berry','strawberry','grape','plum'),
 'herbal':('herbal','herbaceous','rosemary','lavender','thyme','sage','basil'),
 'spicy':('spicy','spice','pepper','clove','cinnamon','ginger','nutmeg','cardamom'),
 'resinous':('resin','resinous','balsamic','incense','frankincense')}

SENSORY_TARGETS = {'LOW': 0.22, 'MEDIUM': 0.50, 'HIGH': 0.78}
SENSORY_CONFIDENCE = {'HIGH': 1.0, 'MEDIUM': 0.65, 'LOW': 0.30}

def has(text, word):
    return bool(re.search(r'(?<![a-z])'+re.escape(word)+r'(?![a-z])',text))

def preferences(text):
    text=str(text).casefold()
    for cn,en in WORDS.items(): text=text.replace(cn,' '+en+' ')
    negative=[]
    for m in re.finditer(r'(?:\bno\b|\bwithout\b|\bavoid\b|\bdislike[ds]?\b|不要|不喜欢|排除)\s*([^.;。；\n]+)',text):
        negative.extend(key for key,words in FAMILIES.items() if any(has(m.group(1),w) for w in (key,*words)))
    negative=set(negative)
    positive={key for key in FAMILIES if has(text,key)}-negative
    return positive,negative

def match_materials(resolver, feeling, mapped_targets, input_text):
    targets={x['dimension']:x for x in feeling.get('dimensions',[]) if x.get('value') in {'LOW','MEDIUM','HIGH'}}
    positive, exclusions=preferences(input_text)
    confidence_values={'HIGH':1.0,'MEDIUM':.65,'LOW':.3}
    ranked=[]; levels={'LOW':.15,'MEDIUM':.5,'HIGH':.85}
    for mid,item in resolver.research_materials.items():
        text=' '.join(item.get('olfactory_descriptors',[])).casefold()
        name=str(item.get('identity',{}).get('name','')).casefold()
        if any(any(has(text+' '+name,w) for w in FAMILIES[k]) for k in exclusions): continue
        caps={}; support=[]; conflicts=[]; details=[]; score=0.
        for dim,target in targets.items():
            evidence=item.get('feeling_capabilities',{}).get(dim)
            lexical=sum(has(text,w) for w in FEATURES.get(dim,()))
            sensory = (item.get('sensory_24d') or {}).get(dim)
            if isinstance(sensory, dict) and sensory.get('value') != 'UNKNOWN' and sensory.get('score') is not None:
                value=float(sensory['score']); confidence=confidence_values.get(str(sensory.get('confidence')).upper(), .3)
                basis=sensory.get('evidence_type', 'DIRECT_EVIDENCE')
            elif evidence:
                value=levels.get(evidence.get('value'),.5); confidence=confidence_values.get(str(evidence.get('confidence')).upper(),.3)
                basis=evidence.get('evidence_type','DERIVED_PROFESSIONAL_INFERENCE')
            elif lexical:
                value=min(.85,.35+.15*lexical); confidence=.25; basis='MODEL_INFERENCE'
            else:
                # Missing material-specific evidence is unknown, not a low odor
                # claim. It contributes nothing to ranking or support.
                value=None; confidence=0.0; basis='UNKNOWN'
            if value is None:
                details.append({'dimension':dim,'target':target['value'],'capability':None,'confidence':0.0,'contribution':0.0,'basis':basis})
                continue
            target_value=levels[target['value']]
            signed=confidence*(1.-2.*abs(value-target_value))
            if target['value']=='LOW' and value>=.5:
                signed-=value*1.3; conflicts.append(dim)
            if target['value']=='HIGH' and value>=.35 or target['value']=='MEDIUM' and lexical or target['value']=='LOW' and value<.5:
                support.append(dim)
            caps[dim]=value; score+=signed
            details.append({'dimension':dim,'target':target['value'],'capability':value,'confidence':confidence,'contribution':round(signed,5),'basis':basis})
        semantic_matches=[]
        for key in positive:
            if any(has(text,w) for w in FAMILIES[key]): score+=1.15;semantic_matches.append(key)
        # Keep semantically incompatible high-impact descriptors from entering
        # an accord merely because they share a broad Feeling dimension. These
        # are ranking penalties, never identity or safety claims.
        if targets.get('sweetness', {}).get('value') == 'HIGH':
            if any(has(text, w) for w in ('phenol','medicinal','roast','coffee','fermented','burnt','meat')):
                score -= 2.25
        if targets.get('greenness', {}).get('value') == 'HIGH' or 'forest' in positive:
            if any(has(text, w) for w in ('roast','coffee','cocoa','musty','fermented','meat')):
                score -= 2.0
        if targets.get('cleanliness', {}).get('value') == 'HIGH' or 'clean' in positive:
            if any(has(text, w) for w in ('feces','medicinal','roast','meat','sulfur')):
                score -= 1.75
        if targets.get('woodiness', {}).get('value') == 'HIGH' and any(has(text, w) for w in ('strawberry','cream','vanilla')):
            score -= 0.8
        knowledge=item.get('professional_knowledge',{})
        observation_count=len(knowledge.get('formula_observations',[]))
        score+=min(.5,observation_count*.04)+min(.3,len(knowledge.get('pair_interactions',[]))*.08)
        if item.get('diffusion')!='UNKNOWN' and targets.get('distance',{}).get('value')=='HIGH':score+=.25
        if item.get('strength')=='VERY_STRONG' and targets.get('intimacy',{}).get('value')=='HIGH':score-=.6
        # Evidence-quality weighting is research ranking only.  It prevents a
        # supplier-name inference from outranking direct material evidence while
        # still allowing real Lin Yuan SKUs to be explored in research mode.
        evidence_weight=float(item.get('research_evidence_weight', 0.5) or 0.5)
        score *= max(0.20, evidence_weight)
        if not support and not semantic_matches:continue
        matched=sorted({x['dimension'] for x in mapped_targets if x.get('mapping_source_dimension_id') in support})
        matched+=sorted(set(support)-{x.get('mapping_source_dimension_id') for x in mapped_targets})
        bridge=resolver.research_bridge.get(mid)
        identity = item.get('identity') or {}
        actual_identity_status = item.get('identity_status') or identity.get('identity_status', 'UNRESOLVED')
        material_name = identity.get('name') if identity.get('name') not in (None, '', 'UNKNOWN') else item.get('catalog_name', mid)
        ranked.append({'knowledge_material_id':mid,'supplier_material_id':mid,'supplier':'LIN_YUAN',
            'canonical_material_id':bridge['canonical_material_id'] if bridge else f'LIN_YUAN:{mid}',
            'material_name':material_name,'identity_status':actual_identity_status,
            'identity_scope':item.get('identity_scope', 'CANONICAL_IDENTITY' if actual_identity_status == 'VERIFIED' else 'SUPPLIER_SKU_ONLY'),
            'production_eligible':False,
            'matched_dimensions':matched,'supported_targets':matched,'conflicting_dimensions':conflicts,
            'unknown_dimensions':sorted(set(targets)-set(support)),'retrieval_score':round(score,6),
            'material_roles':item.get('perfumery_roles',[]),'evidence_refs':item.get('evidence_refs',[]),
            'supplier_material_intelligence':item,'knowledge_coverage':'PARTIAL','research_bridge':bridge,
            'research_match':{'score':round(score,6),'strength':round(sum(caps.values())/max(1,len(caps)),6),
                 'capability_vector':caps,'dimension_assessment':details,'semantic_matches':semantic_matches,
                 'supported_feeling_dimensions':support,'explicit_exclusions':sorted(exclusions),'inference_type':'CONFIDENCE_WEIGHTED_24D_WITH_EXPLICIT_UNKNOWNS'}})
    ranked.sort(key=lambda x:(-x['retrieval_score'],x['supplier_material_id']))
    # Same CAS entries stay in catalog but are not duplicate ingredients.
    unique=[];seen=set()
    for candidate in ranked:
        cas=candidate['supplier_material_intelligence']['identity'].get('cas');key=cas if cas and cas!='UNKNOWN' else candidate['canonical_material_id']
        if key in seen:continue
        seen.add(key); unique.append(candidate)
    return unique[:40]


def match_sensory_profiles(resolver, feeling, *, input_text='', limit=40):
    """Rank every callable supplier sensory profile against a Feeling request.

    Scores are retrieval signals, not formula percentages, safety limits, or
    production claims.  The profile's evidence type and confidence are carried
    into each dimension assessment so derived mappings remain visibly
    distinguishable from direct or packaged odor evidence.
    """
    targets = {
        item.get('dimension'): item.get('value')
        for item in (feeling or {}).get('dimensions', [])
        if item.get('dimension') and item.get('value') in SENSORY_TARGETS
    }
    if not targets:
        return []
    positive, exclusions = preferences(input_text)
    ranked = []
    # ``sensory_materials`` is the complete catalog.  Only profiles with at
    # least one evidence-backed Feeling dimension may enter retrieval; an
    # UNKNOWN-only profile must remain visible but non-callable.
    profiles = getattr(resolver, 'callable_sensory_materials', None)
    if profiles is None:
        profiles = {mid: profile for mid, profile in resolver.sensory_materials.items()
                    if profile.get('feeling_match_eligible') is True}
    for mid, profile in profiles.items():
        vector = profile.get('feeling_24d') or {}
        text = ' '.join(
            [str(x) for x in profile.get('odor_facets', [])]
            + [str(x) for x in profile.get('archetypes', [])]
            + [str(profile.get('supplier_catalog_name', ''))]
        ).casefold()
        if any(any(has(text, word) for word in FAMILIES[key]) for key in exclusions):
            continue
        score = 0.0
        supported = []
        conflicting = []
        unknown = []
        details = []
        for dimension, target_band in targets.items():
            observed = vector.get(dimension)
            if not isinstance(observed, dict) or not isinstance(observed.get('score'), (int, float)):
                unknown.append(dimension)
                details.append({'dimension': dimension, 'target': target_band,
                                'capability': None, 'confidence': 0.0,
                                'contribution': 0.0, 'basis': 'UNKNOWN'})
                continue
            value = float(observed['score'])
            confidence = SENSORY_CONFIDENCE.get(str(observed.get('confidence', 'LOW')).upper(), 0.30)
            closeness = 1.0 - min(1.0, abs(value - SENSORY_TARGETS[target_band]))
            contribution = confidence * closeness
            score += contribution
            if observed.get('value') == target_band or abs(value - SENSORY_TARGETS[target_band]) <= 0.18:
                supported.append(dimension)
            if ((target_band == 'LOW' and value >= 0.65) or
                    (target_band == 'HIGH' and value <= 0.35)):
                conflicting.append(dimension)
            details.append({
                'dimension': dimension, 'target': target_band,
                'capability': value, 'confidence': confidence,
                'contribution': round(contribution, 5),
                'basis': observed.get('evidence_type', 'MODEL_INFERENCE'),
                'evidence_refs': observed.get('evidence_refs', []),
            })
        semantic_matches = []
        for key in positive:
            if any(has(text, word) for word in FAMILIES[key]):
                semantic_matches.append(key)
                score += 1.15
        confidence_bonus = {'HIGH': 0.20, 'MEDIUM': 0.10, 'LOW': 0.0}.get(
            str(profile.get('sensory_confidence', 'LOW')).upper(), 0.0)
        score += confidence_bonus
        identity = profile.get('canonical_identity') or {}
        material_name = identity.get('name') or profile.get('supplier_catalog_name') or mid
        ranked.append({
            'supplier_material_id': mid,
            'supplier': profile.get('supplier', getattr(resolver, 'supplier_id', 'LIN_YUAN')),
            'material_name': material_name,
            'supplier_catalog_name': profile.get('supplier_catalog_name'),
            'canonical_identity': identity,
            'identity_status': profile.get('canonical_identity_status') or identity.get('identity_status', 'UNRESOLVED'),
            'sensory_profile_status': profile.get('sensory_profile_status', 'UNKNOWN'),
            'sensory_confidence': profile.get('sensory_confidence', 'LOW'),
            'callable_scope': profile.get('callable_scope', 'SENSORY_SEARCH_ONLY'),
            'production_eligible': False,
            'formula_search_eligible': profile.get('supplier_scoped_formula_search_eligible') is True,
            'matched_dimensions': sorted(supported),
            'conflicting_dimensions': sorted(conflicting),
            'unknown_dimensions': sorted(unknown),
            'retrieval_score': round(score, 6),
            'evidence_refs': profile.get('evidence_refs', []),
            'sensory_profile': profile,
            'research_match': {
                'score': round(score, 6),
                'dimension_assessment': details,
                'semantic_matches': sorted(semantic_matches),
                'supported_feeling_dimensions': sorted(supported),
                'explicit_exclusions': sorted(exclusions),
                'inference_policy': profile.get('inference_policy'),
            },
        })
    ranked.sort(key=lambda x: (-x['retrieval_score'], -len(x['matched_dimensions']), x['supplier_material_id']))
    return ranked[:max(0, int(limit))]
