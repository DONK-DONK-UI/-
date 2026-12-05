"""Standalone Lin Yuan supplier sensory/formula-research runtime.

This module intentionally depends only on the Python standard library and the
JSON files shipped in this package.  It is designed for validation, demos and
integration hand-off.  It does NOT authorize production, safety or supplied-form
conversion.

原料库选择
----------
支持两套库，默认用 SUNSHINE 25 支核心库：

  SUNSHINE_25_CORE_LIBRARY.json   25 支最小完整库（客户确认的生产集）
  LIN_YUAN_473_SENSORY_PROFILES.json  473 支全量画像（知识参考层）

用环境变量或构造参数切换，方便对比与回滚。
"""
from __future__ import annotations
import json
import os
from pathlib import Path
from typing import Dict, Iterable, List, Mapping, Any
try:
    from .material_label_adoption import MaterialLabelAdoption
except ImportError:
    from material_label_adoption import MaterialLabelAdoption

DIMENSIONS = (
    'airiness','brightness','calmness','coolness','darkness','density','distance','dryness',
    'earthiness','floral','freshness','greenness','intimacy','opacity','openness','richness',
    'sharpness','softness','sweetness','tension','transparency','warmth','wetness','woodiness'
)
TARGET = {'LOW':0.18,'MEDIUM':0.50,'HIGH':0.82}
CONF = {'NONE':0.0,'LOW':0.30,'MEDIUM':0.65,'HIGH':1.0}

#: 默认库文件。改成 473 那个文件名即可回到全量库。
DEFAULT_LIBRARY = 'SUNSHINE_25_CORE_LIBRARY.json'


class LinYuanRuntime:
    def __init__(
        self,
        package_root: str | Path | None = None,
        library: str | None = None,
        *,
        library_path: Path | None = None,
    ):
        root = Path(package_root) if package_root else Path(__file__).resolve().parents[1]
        self.root = root
        # 优先级：构造参数 > 环境变量 > 默认
        name = library or os.environ.get('SUNSHINE_LIBRARY') or DEFAULT_LIBRARY
        path = library_path if library_path is not None else root / 'data' / name
        if not path.exists():
            if library_path is not None:
                raise FileNotFoundError(f'LIBRARY_MISSING: {path}')
            if name == DEFAULT_LIBRARY:
                # Never undo an adoption review by silently restoring the older HIGHs.
                raise FileNotFoundError(f'CORE_LIBRARY_MISSING_NO_HISTORICAL_FALLBACK: {path}')
            # 找不到就退回 473，避免整个链路起不来
            fallback = root / 'data' / 'LIN_YUAN_473_SENSORY_PROFILES.json'
            if not fallback.exists():
                raise FileNotFoundError(f'原料库不存在: {path}')
            path = fallback
        self.library_file = path.name
        self.library_path = path
        payload = json.loads(path.read_text(encoding='utf-8'))
        self.summary = payload['summary']
        self.profiles: Dict[str,dict] = payload['profiles']
        self._validate_shape()
        self.label_review = MaterialLabelAdoption(path, payload)

    @property
    def adoption_review_snapshot(self):
        return self.label_review.snapshot

    def _validate_shape(self):
        # 不再硬编码 473 —— 库可换，只校验结构正确。
        if not self.profiles:
            raise ValueError('原料库为空')
        for mid,p in self.profiles.items():
            vec=p.get('feeling_24d') or {}
            if set(vec) != set(DIMENSIONS):
                raise ValueError(f'{mid}: invalid 24D keys')
            for dim,v in vec.items():
                if v.get('value') == 'UNKNOWN' and v.get('score') is not None:
                    raise ValueError(f'{mid}/{dim}: UNKNOWN must use score=null')

    @property
    def catalog(self) -> Mapping[str,dict]:
        return self.profiles

    @property
    def formula_research_materials(self) -> Dict[str,dict]:
        return {mid:p for mid,p in self.profiles.items()
                if p.get('supplier_scoped_formula_search_eligible') is True
                and p.get('callable_scope') == 'RESEARCH_FORMULA_AND_SENSORY'
                and p.get('canonical_identity_status') != 'CONFLICT'}

    @property
    def sensory_materials(self) -> Dict[str,dict]:
        return {mid:p for mid,p in self.profiles.items() if p.get('feeling_match_eligible') is True}

    @property
    def functional_materials(self) -> Dict[str,dict]:
        return {mid:p for mid,p in self.profiles.items() if p.get('callable_scope') == 'FUNCTIONAL_ONLY'}

    @property
    def context_materials(self) -> Dict[str,dict]:
        return {mid:p for mid,p in self.profiles.items() if p.get('callable_scope') == 'SENSORY_CONTEXT_ONLY'}

    def get(self, supplier_material_id: str) -> dict | None:
        return self.profiles.get(supplier_material_id)

    def match(self, feeling: Mapping[str,Any] | Mapping[str,str], *, mode: str='formula_research',
              limit: int=40, excluded_materials: Iterable[str]=()) -> List[dict]:
        """Rank supplier materials against 24D Feeling bands.

        `feeling` accepts either {dimension: LOW|MEDIUM|HIGH} or the standard
        {'dimensions':[{'dimension':..., 'value':...}]} form.
        UNKNOWN material dimensions contribute nothing.  Evidence tier/identity
        uncertainty affects research ranking but never mutates identity status.
        """
        if 'dimensions' in feeling:
            targets={x.get('dimension'):x.get('value') for x in feeling.get('dimensions',[])
                     if x.get('dimension') in DIMENSIONS and x.get('value') in TARGET}
        else:
            targets={k:v for k,v in feeling.items() if k in DIMENSIONS and v in TARGET}
        if not targets:
            return []
        if mode == 'formula_research':
            pool=self.formula_research_materials
        elif mode == 'sensory':
            pool=self.sensory_materials
        elif mode == 'functional':
            pool=self.functional_materials
        elif mode == 'context':
            pool=self.context_materials
        else:
            raise ValueError('mode must be formula_research, sensory, functional, or context')

        excluded = set(excluded_materials)
        out=[]
        for mid,p in pool.items():
            if mid in excluded:
                continue
            vec=p['feeling_24d']; score=0.0; used=0; matched=[]; conflicts=[]; unknown=[]; pending=[]; details=[]
            for dim,target in targets.items():
                obs=vec.get(dim) or {}
                adoption = self.label_review.decision(mid, dim)
                if not adoption['used_for_feeling']:
                    pending.append(dim)
                    details.append({'dimension':dim, 'target':target,
                        'observed':obs.get('value'), 'raw_score':obs.get('score'),
                        'contribution':0.0, 'evidence_type':obs.get('evidence_type'),
                        'evidence_refs':obs.get('evidence_refs',[]),
                        'reference_status':'PENDING_VERIFICATION', **adoption})
                    continue
                if obs.get('value') == 'UNKNOWN' or not isinstance(obs.get('score'),(int,float)):
                    unknown.append(dim); details.append({'dimension':dim,'target':target,'observed':'UNKNOWN','contribution':0.0}); continue
                val=float(obs['score']); conf=CONF.get(str(obs.get('confidence','LOW')).upper(),0.30)
                closeness=max(0.0,1.0-abs(val-TARGET[target]))
                c=conf*closeness; score+=c; used+=1
                if obs.get('value')==target or abs(val-TARGET[target])<=0.18: matched.append(dim)
                if (target=='LOW' and val>=0.65) or (target=='HIGH' and val<=0.35): conflicts.append(dim); score-=0.35*conf
                details.append({'dimension':dim,'target':target,'observed':obs.get('value'),'score':val,'confidence':conf,'contribution':round(c,5),'evidence_type':obs.get('evidence_type'),'evidence_provenance_ids':obs.get('evidence_provenance_ids',[]),
                    'evidence_refs':obs.get('evidence_refs',[]),
                    'reference_status':'RECORDED' if (obs.get('evidence_refs') or obs.get('evidence_provenance_ids')) else 'MISSING_REFERENCE', **adoption})
            # Keep excluded candidates in the audit even when they cannot be selected.
            if used == 0 and not pending: continue
            score /= max(1,len(targets))
            evidence_weight=float(p.get('research_evidence_weight',0.42) or 0.42)
            score *= evidence_weight
            # Mild identity uncertainty penalty for ordering only; supplier SKU remains callable.
            if p.get('canonical_identity_status') != 'VERIFIED': score *= 0.90
            if conflicts: score *= max(0.35, 1.0-0.15*len(conflicts))
            out.append({
                'supplier_material_id':mid,
                'supplier_catalog_name':p.get('supplier_catalog_name'),
                'canonical_identity_status':p.get('canonical_identity_status'),
                'identity_scope':p.get('identity_scope'),
                'product_type':p.get('product_type'),
                'sensory_confidence':p.get('sensory_confidence'),
                'research_evidence_tier':p.get('research_evidence_tier'),
                'research_evidence_weight':evidence_weight,
                'formula_research_eligible':p.get('supplier_scoped_formula_search_eligible') is True,
                'production_eligible':False,
                'matched_dimensions':sorted(matched),
                'conflicting_dimensions':sorted(conflicts),
                'unknown_dimensions':sorted(unknown),
                'pending_review_dimensions':sorted(pending),
                'selection_eligible':used > 0,
                'retrieval_score':round(score,6),
                'dimension_assessment':details,
                'sensory_character_description_zh':p.get('sensory_character_description_zh'),
                'evidence_provenance':p.get('evidence_provenance',[]),
            })
        out.sort(key=lambda x:(-x['retrieval_score'],-len(x['matched_dimensions']),x['supplier_material_id']))
        return out[:max(0,int(limit))]

if __name__ == '__main__':
    rt=LinYuanRuntime()
    print(json.dumps({'catalog':len(rt.catalog),'formula_research':len(rt.formula_research_materials),'sensory':len(rt.sensory_materials),'functional':len(rt.functional_materials),'context':len(rt.context_materials)},ensure_ascii=False))
