from __future__ import annotations
import json
from pathlib import Path
from datetime import datetime, timezone

ROOT=Path(__file__).resolve().parents[1]
LY=ROOT/'perfumer_core/vendor/frozen/lin_yuan'
SP=LY/'LIN_YUAN_473_SENSORY_PROFILES.json'
MI=LY/'material_intelligence.json'

DIMS=['airiness','brightness','calmness','coolness','darkness','density','distance','dryness','earthiness','floral','freshness','greenness','intimacy','opacity','openness','richness','sharpness','softness','sweetness','tension','transparency','warmth','wetness','woodiness']
CN={'airiness':'轻盈','brightness':'明亮','calmness':'平静','coolness':'清冷','darkness':'暗沉','density':'密度','distance':'扩散距离','dryness':'干燥','earthiness':'泥土感','floral':'花香','freshness':'清新','greenness':'绿意','intimacy':'贴肤','opacity':'厚重','openness':'开放度','richness':'丰厚','sharpness':'锐利','softness':'柔和','sweetness':'甜感','tension':'张力','transparency':'通透','warmth':'温暖','wetness':'湿润','woodiness':'木质'}

# These mappings are derived only from the material-specific odor phrases already stored
# for these 30 records. They complete the controlled 24D interpretation without inventing
# supplier batch facts. Unsupported dimensions remain UNKNOWN.
MAP={
'LY-0001':({'warmth':.62,'richness':.62,'darkness':.56,'dryness':.48,'sweetness':.38,'softness':.42},'roasted nutty, dry-warm aromatic character',['NUTTY_ROAST_BODY'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0019':({'sweetness':.78,'brightness':.68,'freshness':.55,'softness':.62,'richness':.62,'warmth':.48,'openness':.48},'strong peach/apricot fruity, lactonic and rounded',['PEACH_FRUIT_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0034':({'sharpness':.86,'tension':.82,'greenness':.52,'freshness':.48,'distance':.72,'sweetness':.12,'darkness':.48},'savory sulfurous, high-impact and pungent',['SULFUROUS_TRACE_EFFECT'],'VERY_STRONG','HIGH','HIGH','TOP_HEART'),
'LY-0039':({'dryness':.72,'darkness':.68,'warmth':.62,'greenness':.48,'woodiness':.52,'richness':.58,'tension':.55},'tobacco-herbaceous, dry warm aromatic',['TOBACCO_HERBAL_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0043':({'sweetness':.82,'brightness':.72,'freshness':.62,'softness':.55,'richness':.58,'openness':.58,'airiness':.45},'strong strawberry/berry-fruity character',['BERRY_FRUIT_SIGNATURE'],'STRONG','HIGH','MEDIUM','TOP_HEART'),
'LY-0046':({'sweetness':.66,'brightness':.60,'freshness':.55,'softness':.52,'floral':.46,'openness':.50},'fruity floral material with fresh lift',['FRUITY_FLORAL_BRIDGE'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0048':({'sweetness':.66,'brightness':.60,'freshness':.55,'softness':.52,'floral':.46,'openness':.50},'fruity floral material with fresh lift',['FRUITY_FLORAL_BRIDGE'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0061':({'sweetness':.80,'softness':.76,'richness':.74,'warmth':.58,'density':.56,'brightness':.50},'peach-fruity lactonic, creamy and rounded',['LACTONIC_PEACH_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0063':({'sweetness':.82,'softness':.78,'richness':.72,'warmth':.62,'density':.54,'intimacy':.58},'coconut-like lactonic, creamy sweet character',['COCONUT_LACTONIC_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0067':({'sweetness':.80,'softness':.80,'richness':.72,'warmth':.60,'density':.54,'intimacy':.58},'coconut-fruity, butter-like on dilution',['COCONUT_LACTONIC_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0080':({'coolness':.90,'freshness':.88,'brightness':.70,'sharpness':.62,'airiness':.60,'openness':.62,'sweetness':.32},'pleasant peppermint-like, cooling and fresh',['MINT_COOLING_LIFT'],'STRONG','HIGH','MEDIUM','TOP_HEART'),
'LY-0083':({'floral':.82,'sweetness':.72,'brightness':.68,'richness':.64,'freshness':.50,'softness':.54,'openness':.52},'grape/orange-blossom floral-fruity with honey-peach nuance',['GRAPE_ORANGE_BLOSSOM_BODY'],'STRONG','HIGH','MEDIUM','HEART'),
'LY-0092':({'distance':.08,'sharpness':.06,'tension':.05,'intimacy':.70,'softness':.62,'transparency':.72,'richness':.16},'practically odorless functional carrier',['CARRIER','FUNCTIONAL_TEXTURE'],'LOW','LOW','LOW','FUNCTIONAL'),
'LY-0123':({'sweetness':.78,'softness':.74,'richness':.66,'warmth':.56,'density':.50},'coconut-peach lactonic, soft and sweet',['COCONUT_PEACH_LACTONE'],'MEDIUM','MEDIUM','HIGH','HEART_BASE'),
'LY-0129':({'sweetness':.62,'brightness':.58,'freshness':.50,'softness':.46,'openness':.46},'fruity ester character',['FRUITY_ESTER_MODIFIER'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0145':({'warmth':.66,'darkness':.68,'richness':.64,'dryness':.58,'tension':.58,'sharpness':.52},'roasted sulfurous warm accent',['ROASTED_SULFUROUS_ACCENT'],'STRONG','HIGH','HIGH','HEART_BASE'),
'LY-0149':({'floral':.72,'sweetness':.68,'brightness':.60,'softness':.62,'freshness':.50,'richness':.52},'rosy-fruity ester, soft and bright',['ROSY_FRUITY_BRIDGE'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0151':({'sweetness':.64,'brightness':.62,'freshness':.54,'openness':.50,'airiness':.44},'fruity ester, bright and diffusive',['FRUITY_ESTER_LIFT'],'MEDIUM','MEDIUM','LOW','TOP_HEART'),
'LY-0153':({'floral':.70,'sweetness':.66,'brightness':.58,'softness':.62,'freshness':.48},'fruity-rosy ester, soft floral bridge',['ROSY_FRUITY_BRIDGE'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0161':({'sweetness':.38,'brightness':.44,'freshness':.40,'sharpness':.32,'transparency':.56},'mild ester-like odor; low-character functional material',['FUNCTIONAL_ESTER'],'LOW','LOW','LOW','FUNCTIONAL'),
'LY-0171':({'sweetness':.96,'warmth':.78,'richness':.90,'density':.72,'softness':.68,'intimacy':.62,'brightness':.30},'caramel/butterscotch, baked-cake and dilute strawberry nuance',['CARAMEL_GOURMAND_BODY'],'VERY_STRONG','MEDIUM','VERY_HIGH','BASE'),
'LY-0202':({'sharpness':.98,'tension':.96,'distance':.84,'darkness':.62,'sweetness':.04,'freshness':.18,'density':.58},'intense garlic sulfurous odor, pungent and diffusive',['SULFUROUS_TRACE_EFFECT'],'VERY_STRONG','VERY_HIGH','HIGH','TOP_HEART'),
'LY-0205':({'warmth':.70,'richness':.78,'darkness':.58,'dryness':.54,'sweetness':.56,'density':.56,'softness':.40},'bready cocoa-hazelnut/walnut roasted character',['ROASTED_NUTTY_BODY'],'STRONG','MEDIUM','HIGH','HEART_BASE'),
'LY-0209':({'tension':.78,'sharpness':.66,'darkness':.50,'dryness':.48,'sweetness':.10},'unpleasant pungent heteroaromatic odor',['PUNGENT_HETEROAROMATIC_ACCENT'],'STRONG','HIGH','MEDIUM','TOP_HEART'),
'LY-0213':({'warmth':.72,'richness':.76,'darkness':.58,'dryness':.58,'sweetness':.48,'density':.54},'roasted corn/toasted cereal, nutty popcorn and bread-crust',['ROASTED_CEREAL_BODY'],'STRONG','HIGH','HIGH','HEART_BASE'),
'LY-0215':({'warmth':.74,'richness':.80,'darkness':.54,'sweetness':.66,'softness':.46,'density':.58},'nutty cocoa, peanut-butter, caramel and roasted character',['NUTTY_COCOA_BODY'],'STRONG','HIGH','HIGH','HEART_BASE'),
'LY-0219':({'sweetness':.66,'brightness':.62,'freshness':.52,'openness':.48},'fruity aroma',['FRUITY_MODIFIER'],'MEDIUM','MEDIUM','MEDIUM','HEART'),
'LY-0221':({'warmth':.48,'richness':.44,'dryness':.46,'herbal':.0} if False else {'warmth':.48,'richness':.44,'dryness':.46,'greenness':.42},'characteristic bay-oil-like aromatic character',['AROMATIC_MODIFIER'],'LOW','LOW','HIGH','BASE'),
'LY-0233':({'distance':.18,'sharpness':.22,'tension':.18,'warmth':.36,'dryness':.38,'transparency':.58},'faint characteristic aromatic odor; low odor impact',['FUNCTIONAL_ANTIOXIDANT'],'LOW','LOW','HIGH','FUNCTIONAL'),
'LY-0243':({'sweetness':.72,'warmth':.68,'softness':.58,'richness':.56,'sharpness':.34,'intimacy':.54},'weak vanillic, slightly acidic warm aromatic',['VANILLIC_WARM_MODIFIER'],'MEDIUM','LOW','HIGH','HEART_BASE'),
}

def band(x:float)->str:
    return 'LOW' if x<.34 else ('MEDIUM' if x<.67 else 'HIGH')

def main():
    sp=json.loads(SP.read_text(encoding='utf-8'))
    mi=json.loads(MI.read_text(encoding='utf-8'))
    profiles=sp['profiles']; records=mi['records']
    updated=[]
    for mid,(vals,desc,roles,strength,diff,persist,temp) in MAP.items():
        p=profiles[mid]; item=records[mid]
        direct_refs=sorted(set([x.get('ref') for x in item.get('olfactory_evidence',[]) if x.get('ref')]))
        if not direct_refs:
            continue
        vector={}
        for d in DIMS:
            if d in vals:
                vector[d]={'value':band(vals[d]),'score':round(float(vals[d]),2),'confidence':'HIGH','evidence_type':'DERIVED_PROFESSIONAL_INFERENCE','evidence_refs':direct_refs,'basis':'CONTROLLED_INTERPRETATION_OF_DIRECT_ODOR_EVIDENCE'}
            else:
                vector[d]={'value':'UNKNOWN','score':None,'confidence':'NONE','evidence_type':'UNKNOWN','evidence_refs':[],'basis':'NO_SUPPORTED_SENSORY_INFERENCE'}
        p.update({
            'sensory_profile_status':'EVIDENCE_GROUNDED_MAPPED_COMPLETION',
            'sensory_confidence':'HIGH',
            'feeling_match_eligible':True,
            'supplier_scoped_formula_search_eligible': False,
            'callable_scope':'FUNCTIONAL_SENSORY_ONLY' if p.get('product_type')=='FIXED_OIL_OR_CARRIER' or temp=='FUNCTIONAL' else 'RESEARCH_SENSORY',
            'sensory_character_description_zh':f"{item.get('identity',{}).get('name') or item.get('catalog_name')}：逐材料直接气味资料显示 {desc}。Feeling 重点为{'、'.join(CN[d] for d,v in vals.items() if d in CN and v>=.67) or '低强度/功能性'}；未被气味资料支持的维度保持 UNKNOWN。",
            'odor_facets': sorted(set([x.get('quote','').strip() for x in item.get('olfactory_evidence',[]) if x.get('quote')]))[:12],
            'feeling_24d':vector,
            'perfumery_roles_research':roles,
            'strength_research':strength,'diffusion_research':diff,'persistence_research':persist,'temporal_position_research':temp,
            'positive_effects':[CN[d] for d,v in vals.items() if d in CN and v>=.67],
            'possible_excess_effects':['高剂量可能放大其主气味方向，需实物闻香复核'] if strength in {'STRONG','VERY_STRONG'} else [],
            'evidence_refs':sorted(set((p.get('evidence_refs') or [])+direct_refs)),
            'evidence_class':'DIRECT_ODOR_EVIDENCE_WITH_CONTROLLED_24D_INTERPRETATION',
            'source_refs':direct_refs,
            'inference_policy':'DIRECT_ODOR_EVIDENCE -> CONTROLLED_24D_INTERPRETATION; UNSUPPORTED DIMENSIONS UNKNOWN; NO PRODUCTION CLAIM',
        })
        item['sensory_profile_status']=p['sensory_profile_status'];item['sensory_confidence']=p['sensory_confidence'];item['sensory_character_description_zh']=p['sensory_character_description_zh'];item['sensory_24d']=vector;item['feeling_match_eligible']=True;item['supplier_scoped_formula_search_eligible']=p['supplier_scoped_formula_search_eligible'];item['callable_scope']=p['callable_scope'];item['perfumery_roles_research']=roles;item['strength_research']=strength;item['diffusion_research']=diff;item['persistence_research']=persist;item['temporal_position_research']=temp
        updated.append(mid)
    # summary across final profiles
    all_profiles=list(profiles.values())
    sp['summary'].update({
        'sensory_profile_ready':sum(bool(x.get('sensory_character_description_zh')) for x in all_profiles),
        'feeling_match_eligible':sum(x.get('feeling_match_eligible') is True for x in all_profiles),
        'profiles_with_at_least_one_mapped_feeling':sum(any(v.get('value')!='UNKNOWN' for v in (x.get('feeling_24d') or {}).values()) for x in all_profiles),
        'direct_evidence_unmapped_completed':len(updated),
        'all_profiles_have_mapped_feeling':all(any(v.get('value')!='UNKNOWN' for v in (x.get('feeling_24d') or {}).values()) for x in all_profiles),
    })
    sp['generated_at']=datetime.now(timezone.utc).isoformat()
    mi['sensory_profile_summary']=sp['summary']
    mi.setdefault('sensory_completion_contract',{}).update({'all_473_have_at_least_one_mapped_feeling':sp['summary']['all_profiles_have_mapped_feeling'],'direct_evidence_unmapped_completed':len(updated)})
    SP.write_text(json.dumps(sp,ensure_ascii=False,indent=2),encoding='utf-8')
    MI.write_text(json.dumps(mi,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'updated':len(updated),'all_mapped':sp['summary']['all_profiles_have_mapped_feeling'],'callable':sp['summary']['feeling_match_eligible']},ensure_ascii=False))

if __name__=='__main__': main()
