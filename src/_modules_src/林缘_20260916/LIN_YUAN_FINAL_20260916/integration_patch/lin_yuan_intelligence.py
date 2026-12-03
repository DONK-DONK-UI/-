from __future__ import annotations
import json, re
from pathlib import Path
from collections import Counter, defaultdict

DIMENSIONS = ["airiness","brightness","calmness","coolness","darkness","density","distance","dryness","earthiness","floral","freshness","greenness","intimacy","opacity","openness","richness","sharpness","softness","sweetness","tension","transparency","warmth","wetness","woodiness"]

def _norm(s): return re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()
def load_lin_yuan_intelligence(vendor_root: Path):
    root=vendor_root/"lin_yuan"; inv=json.loads((root/"inventory/master_inventory.json").read_text(encoding="utf-8")); ident=json.loads((root/"identity/identity_index.json").read_text(encoding="utf-8")); fp=root/"feeling/feeling_profiles.json"; feel=json.loads(fp.read_text(encoding="utf-8")) if fp.exists() else {"records":[]}
    cached=root/"material_intelligence.json"
    if cached.exists():
        data=json.loads(cached.read_text(encoding="utf-8")); data["catalog_count"]=len(inv.get("records",[])); return normalize_completion(data, inv, ident)
    byid={x["material_id"]:x for x in ident.get("records",[])}; byfeel={x["supplier_material_id"]:x for x in feel.get("records",[])}
    profiles={}
    profile_paths={p.stem:p for p in (root/"profiles").glob("*.json")}
    for mid, base in byid.items():
        p=profile_paths.get(mid); x=json.loads(p.read_text(encoding="utf-8")) if p else {"material_id":mid,"canonical_identity":base.get("canonical_identity",{}),"identity_confidence":base.get("identity_confidence"),"olfactory_profile":{},"evidence_refs":[]}
        ci=x.get("canonical_identity",{}); status=ci.get("identity_status","UNRESOLVED"); odors=x.get("olfactory_profile",{}).get("source_descriptions",[]); fp=byfeel.get(mid,{}).get("feeling_dimensions",{})
        roles=[]
        text=" ".join(odors).lower()
        # Roles are bounded professional interpretations of direct odor language.
        if any(k in text for k in ("lemon","citrus","mint","peppermint","pine","fresh","green","grass")): roles += ["LIFT"]
        if any(k in text for k in ("floral","rose","jasmine","blossom","lavender")): roles += ["HEART","FLORAL_BODY"]
        if any(k in text for k in ("woody","wood","musk","balsamic","earthy","resin")): roles += ["BASE_SUPPORT"]
        if any(k in text for k in ("sweet","vanilla","caramel","buttery","coconut","fruity","berry","strawberry")): roles += ["SWEETNESS_ACCENT"]
        if any(k in text for k in ("sharp","pungent","garlic","phenolic","medicinal")): roles += ["TRACE_EFFECT"]
        roles=sorted(set(roles)); known=sorted(set(fp.keys())); eligible=status=="VERIFIED" and (bool(odors) or bool(known) or bool(roles))
        profiles[mid]={"supplier_material_id":mid,"supplier":"LIN_YUAN","identity":ci,"identity_status":status,"identity_confidence":x.get("identity_confidence"),"olfactory_descriptors":odors,"feeling_capabilities":fp,"perfumery_roles":roles,"evidence_refs":sorted(set(x.get("evidence_refs",[])+x.get("olfactory_profile",{}).get("evidence_refs",[]))),"strength":"UNKNOWN","diffusion":"UNKNOWN","persistence":"UNKNOWN","dose_behavior":"UNKNOWN","temporal_position":"UNKNOWN","interaction":"UNKNOWN","production_spec":{"concentration":"UNKNOWN","form":"UNKNOWN","carrier":"UNKNOWN","coa":"UNKNOWN","sds":"UNKNOWN","batch":"UNKNOWN","ifra":"UNKNOWN"},"formula_search_eligible":eligible,"as_supplied_status":"REVIEW_REQUIRED","production_status":"REVIEW_REQUIRED","provenance":{"profile":f"lin_yuan/profiles/{mid}.json","catalog_source":"LIN_YUAN_PRODUCT_CATALOG_PDF"}}
    return normalize_completion({"schema_version":"1.1.0","supplier":"LIN_YUAN","catalog_count":len(inv.get("records",[])),"records":profiles}, inv, ident)


def normalize_completion(data, inventory=None, identity_index=None):
    """Attach an explicit disposition to every catalog record.

    This deliberately separates digital research evidence from supplier production
    evidence. Unknown dose, carrier, COA, SDS and IFRA fields remain unknown and
    never become an implicit production claim.
    """
    records = data.get("records", {})
    if isinstance(records, list):
        records = {x.get("supplier_material_id") or x.get("material_id"): x for x in records}
        data["records"] = records
    inventory = inventory or []
    if isinstance(inventory, dict): inventory = inventory.get("records", [])
    identity_rows = identity_index if isinstance(identity_index, list) else (identity_index or {}).get('records', [])
    identities = {x.get('material_id'): x for x in identity_rows}
    for row in inventory:
        mid = row.get("supplier_material_id")
        if not mid: continue
        item = records.setdefault(mid, {"supplier_material_id": mid, "supplier": "LIN_YUAN"})
        ident = item.get("identity") or identities.get(mid, {}).get("canonical_identity") or {}
        item["identity"] = ident
        item["identity_status"] = item.get("identity_status") or ident.get("identity_status") or row.get("identity_status", "UNRESOLVED")
        item.setdefault("identity_confidence", identities.get(mid, {}).get("identity_confidence", "none"))
        item.setdefault("olfactory_descriptors", [])
        item.setdefault("feeling_capabilities", {})
        item.setdefault("perfumery_roles", [])
        item.setdefault("evidence_refs", [])
        item.setdefault("production_spec", {k: "UNKNOWN" for k in ("concentration", "form", "carrier", "coa", "sds", "batch", "ifra")})
        # Only direct odor, Feeling evidence, or a role with evidence can admit a
        # material to research. Identity alone is an explicit review state.
        evidence_ready = bool(item.get("olfactory_descriptors") or item.get("feeling_capabilities") or item.get("perfumery_roles"))
        status = str(item.get("identity_status") or "UNRESOLVED").upper()
        if item.get('non_perfumery_reason'):
            disposition, blocker = 'NOT_PERFUMERY_ELIGIBLE', 'NON_PERFUMERY_MATERIAL'
        elif status in {"CONFLICT", "IDENTITY_CONFLICT"}:
            disposition, blocker = "IDENTITY_CONFLICT", "IDENTITY_CONFLICT"
        elif status != "VERIFIED":
            disposition, blocker = "IDENTITY_UNRESOLVED", "IDENTITY_UNRESOLVED"
        elif evidence_ready:
            disposition, blocker = "FORMULA_SEARCH_ELIGIBLE", None
        else:
            disposition, blocker = "REVIEW_REQUIRED", "NO_PERFUMERY_EVIDENCE"
        item["completion_status"] = disposition
        item["formula_search_eligible"] = disposition == "FORMULA_SEARCH_ELIGIBLE"
        item["research_eligibility"] = "ELIGIBLE" if item["formula_search_eligible"] else "REVIEW_REQUIRED"
        item["knowledge_coverage"] = item.get("knowledge_coverage") or ("PARTIAL" if disposition == "FORMULA_SEARCH_ELIGIBLE" else "UNKNOWN")
        item["blockers"] = [blocker] if blocker else []
        item["production_status"] = "REVIEW_REQUIRED"
        item["as_supplied_status"] = "REVIEW_REQUIRED"
        item.setdefault("capability_evidence", {})
        for field in ("strength", "diffusion", "persistence", "dose_behavior", "temporal_position", "interaction"):
            item.setdefault(field, "UNKNOWN")
    data["catalog_count"] = len(inventory) or len(records)
    data["completion_statuses"] = dict(Counter(x.get("completion_status", "REVIEW_REQUIRED") for x in records.values()))
    data["coverage_matrix"] = capability_coverage(records.values())
    data["completion_contract"] = {
        "all_catalog_records_dispositioned": len(records) == data["catalog_count"],
        "production_fields_are_evidence_gated": True,
        "unknowns_are_not_claims": True,
    }
    return data


def capability_coverage(records):
    records = [x for x in records if x.get('formula_search_eligible')]
    families = {"citrus": ("citrus", "lemon", "orange", "bergamot"), "green": ("green", "grass", "leaf", "herbal"),
                "floral": ("floral", "rose", "jasmine", "blossom", "lavender"), "fruity": ("fruity", "berry", "pear", "apple", "fruit"),
                "gourmand": ("sweet", "vanilla", "caramel", "butter", "creamy"), "woody": ("wood", "woody", "cedar", "pine", "resin"),
                "musky": ("musk", "animalic"), "earthy": ("earth", "moss", "patchouli"), "aquatic": ("watery", "wet", "seashore"),
                "dry": ("dry", "resin", "cedar"), "cool": ("cool", "mint", "menthol", "camphor"), "warm": ("warm", "spicy", "balsamic"),
                "transparent": ("light", "fresh", "airy"), "dense": ("dense", "rich", "musk", "resin"), "intimate": ("soft", "musk", "warm"), 'diffusive': ('diffusive', 'diffusion', 'radiant')}
    out = {}
    for family, words in families.items():
        rows = []
        for item in records:
            text = " ".join(item.get("olfactory_descriptors", [])).casefold()
            if any(word in text for word in words): rows.append(item.get("supplier_material_id"))
        out[family] = {"count": len(rows), "supplier_material_ids": sorted(x for x in rows if x)}
    return out

def summarize(intel):
    rec=list(intel['records'].values()); c=Counter(x.get('identity_status') for x in rec); d=Counter(x.get('completion_status') for x in rec)
    out={'raw_catalog_count':intel['catalog_count'],'identity_verified':c['VERIFIED'],'identity_provisional':c['PROVISIONAL_REVIEW']+c['PROVISIONAL'],'identity_unresolved':c['UNRESOLVED'],'identity_conflict':c['CONFLICT'],
         'usable_olfactory_intelligence':sum(bool(x.get('olfactory_evidence') or x.get('olfactory_descriptors')) for x in rec),'usable_feeling_intelligence':sum(bool(x.get('feeling_capabilities')) for x in rec),
         'usable_perfumery_role_intelligence':sum(bool(x.get('perfumery_roles')) for x in rec),'with_professional_role_knowledge':sum(bool(x.get('professional_knowledge',{}).get('material_role_claims')) for x in rec),
         'formula_search_eligible':d['FORMULA_SEARCH_ELIGIBLE'],'review_required':d['REVIEW_REQUIRED'],'not_perfumery_eligible':d['NOT_PERFUMERY_ELIGIBLE'],'as_supplied_ready':0,'production_ready':0,
         'research_bridge_count':sum(bool(x.get('knowledge_identity_bridge')) for x in rec)}
    out['legacy_formula_search_eligible'] = out['formula_search_eligible']
    out['sensory_feeling_match_eligible'] = sum(x.get('feeling_match_eligible') is True for x in rec)
    out['sensory_formula_search_eligible'] = sum(x.get('supplier_scoped_formula_search_eligible') is True for x in rec)
    for field in ('strength','temporal_position','diffusion','persistence','dose_behavior','interaction'):
        out['with_'+field+'_knowledge']=sum(x.get(field,'UNKNOWN')!='UNKNOWN' for x in rec)
    out['with_convertible_dose_knowledge']=sum(any(o.get('active_basis_known') for o in x.get('professional_knowledge',{}).get('formula_observations',[])) for x in rec)
    return out
