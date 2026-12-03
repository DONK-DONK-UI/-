from __future__ import annotations
from pathlib import Path
import json
import re
import sqlite3
from .supplier_knowledge import knowledge_snapshot, exact_bridge, material_knowledge
from .authority import load_verified_production_registry
from .production_data import normalize_concentration


class LinYuanSupplierResolver:
    """Authorized external mappings are authoritative; frozen catalogs are reference data."""
    def __init__(self, registry_path: Path, identity_path: Path, inventory_path: Path, authority_context=None, *, supplier_id='LIN_YUAN', knowledge_connection=None):
        self.registry_path = registry_path
        self.identity_path = identity_path
        self.inventory_path = inventory_path
        self.supplier_id = supplier_id
        self.registry = load_verified_production_registry('supplier', registry_path, authority_context)
        self.version = self.registry['version']
        self.intelligence = self._load_intelligence()
        self._sensory_profiles = self._load_sensory_profiles()
        self.knowledge = knowledge_snapshot(knowledge_connection) if knowledge_connection is not None else self._load_knowledge()
        self.research_bridge = self._load_research_bridge()
        self.bridge_by_canonical = {row['canonical_material_id']: row for row in self.research_bridge.values()}

    def _load_intelligence(self):
        path = self.identity_path.parent.parent / 'material_intelligence.json'
        if not path.is_file():
            return {}
        try:
            payload = json.loads(path.read_text(encoding='utf-8'))
            return payload.get('records', {}) if isinstance(payload, dict) else {}
        except (OSError, ValueError):
            return {}

    def _load_sensory_profiles(self):
        """Load the complete supplier sensory layer without changing formula gates.

        The standalone profile export is the authoritative retrieval surface for
        all 473 catalog rows.  The enhanced material intelligence export carries
        the same fields, so it is a deterministic fallback for older deliveries
        that have not packaged the standalone file yet.
        """
        root = self.identity_path.parent.parent
        path = root / 'LIN_YUAN_473_SENSORY_PROFILES.json'
        if path.is_file():
            try:
                payload = json.loads(path.read_text(encoding='utf-8'))
                profiles = payload.get('profiles', {}) if isinstance(payload, dict) else {}
                expected_ids = set(self.intelligence)
                if isinstance(profiles, dict) and profiles and (not expected_ids or expected_ids.issubset(profiles)):
                    return profiles
            except (OSError, ValueError):
                pass
        profiles = {}
        for mid, item in self.intelligence.items():
            vector = item.get('sensory_24d')
            if not isinstance(vector, dict):
                continue
            identity = item.get('identity') or {}
            profiles[mid] = {
                'supplier_material_id': mid,
                'supplier': item.get('supplier', self.supplier_id),
                'supplier_catalog_name': item.get('catalog_name'),
                'canonical_identity': identity,
                'canonical_identity_status': item.get('identity_status') or identity.get('identity_status'),
                'product_type': item.get('product_type', 'UNKNOWN'),
                'sensory_profile_status': item.get('sensory_profile_status', 'MATERIAL_INTELLIGENCE_FALLBACK'),
                'sensory_confidence': item.get('sensory_confidence', 'LOW'),
                'feeling_match_eligible': item.get('feeling_match_eligible') is True,
                'supplier_scoped_formula_search_eligible': item.get('supplier_scoped_formula_search_eligible') is True,
                'callable_scope': item.get('callable_scope', 'SENSORY_SEARCH_ONLY'),
                'sensory_character_description_zh': item.get('sensory_character_description_zh', ''),
                'odor_facets': item.get('olfactory_descriptors', []),
                'archetypes': item.get('sensory_archetypes', []),
                'feeling_24d': vector,
                'perfumery_roles_research': item.get('perfumery_roles_research', []),
                'strength_research': item.get('strength_research', item.get('strength', 'UNKNOWN')),
                'diffusion_research': item.get('diffusion_research', item.get('diffusion', 'UNKNOWN')),
                'persistence_research': item.get('persistence_research', item.get('persistence', 'UNKNOWN')),
                'temporal_position_research': item.get('temporal_position_research', item.get('temporal_position', 'UNKNOWN')),
                'positive_effects': item.get('positive_effects', []),
                'possible_excess_effects': item.get('possible_excess_effects', []),
                'evidence_refs': item.get('evidence_refs', []),
                'inference_policy': 'DIRECT_EVIDENCE_OVERRIDES_MODEL; MODEL_COMPLETION_IS_RESEARCH_ONLY; NO_SAFETY_OR_PRODUCTION_CLAIM',
                'production_status': 'REVIEW_REQUIRED',
            }
        return profiles

    def _load_research_bridge(self):
        if not self.knowledge: return {}
        return {mid: bridge for mid, item in self.intelligence.items()
                if (bridge := exact_bridge(item, self.knowledge)) is not None}

    def _load_knowledge(self):
        db = self.identity_path.parent.parent.parent / 'knowledge_system' / 'database' / 'perfumery_knowledge_core_v4_7_1.sqlite3'
        if not db.is_file(): return {}
        try:
            with sqlite3.connect(f'file:{db.as_posix()}?mode=ro', uri=True) as conn:
                return knowledge_snapshot(conn)
        except sqlite3.Error:
            return {}

    @staticmethod
    def _normalize_name(value):
        return re.sub(r'\s+', ' ', str(value or '').casefold()).strip()

    @property
    def research_materials(self):
        """Supplier-scoped research formula pool.

        Canonical identity verification is NOT required for digital research when a
        real Lin Yuan SKU has a usable supplier-scoped sensory profile.  Such rows
        remain explicitly SUPPLIER_SKU_ONLY / RESEARCH_ONLY and never gain
        production authority from this gate.  Identity conflicts and functional
        carriers are excluded upstream by supplier_scoped_formula_search_eligible.
        """
        return {mid: item for mid, item in self.intelligence.items()
                if item.get('supplier') == self.supplier_id
                and item.get('supplier_scoped_formula_search_eligible') is True
                and item.get('feeling_match_eligible') is True
                and item.get('identity_status') != 'CONFLICT'}

    @property
    def sensory_materials(self):
        """Return the complete supplier sensory catalog.

        Catalog exposure is deliberately wider than candidate retrieval and
        formula generation.  UNKNOWN-only rows remain visible for audit and
        data-completion work, but the matching path uses
        :attr:`callable_sensory_materials` so they cannot become candidates.
        """
        return {mid: item for mid, item in self._sensory_profiles.items()
                if item.get('supplier', self.supplier_id) == self.supplier_id}

    @property
    def callable_sensory_materials(self):
        """Evidence-grounded profiles admitted to Feeling retrieval."""
        return {mid: item for mid, item in self.sensory_materials.items()
                if item.get('feeling_match_eligible') is True}

    @staticmethod
    def _text_tokens(value):
        return set(re.findall(r'[a-z0-9]+', str(value).lower()))

    def match_research_materials(self, feeling, mapped_targets, *, input_text=''):
        from .material_matching import match_materials
        return match_materials(self, feeling, mapped_targets, input_text)

    def match_sensory_materials(self, feeling, *, input_text='', limit=40):
        """Rank the complete 473-row sensory layer for research retrieval only."""
        from .material_matching import match_sensory_profiles
        return match_sensory_profiles(self, feeling, input_text=input_text, limit=limit)

    def allowed_material_pool(self, candidates):
        """Return only candidates with verified canonical identity and an authorized mapping.

        This is the supplier search-space boundary. The frozen Lin Yuan catalog is
        reference data only; an authorized mapping row is required for admission.
        """
        supplier_id = getattr(self, 'supplier_id', 'LIN_YUAN')
        mappings = self.registry.get('records', [])
        research = self.research_materials
        resolutions = {row['canonical_material_id']: self.resolve(row['canonical_material_id']) for row in mappings if row.get('canonical_material_id')}
        mapped_ids = {mid for mid, resolution in resolutions.items() if resolution['status'] == 'RESOLVED'}
        eligible = []
        excluded = []
        for candidate in candidates:
            canonical_id = candidate.get('canonical_material_id')
            supplier_mid = candidate.get('supplier_material_id')
            verified_identity = candidate.get('identity_status') == 'VERIFIED'
            mapping_ok = canonical_id in mapped_ids and verified_identity
            research_ok = supplier_mid in research
            # Research-only supplier SKU identity is sufficient for digital formula
            # candidate admission; verified identity remains required for production
            # registry resolution.  These states are never conflated.
            if mapping_ok or research_ok:
                candidate['supplier_scope_authority'] = ('VERIFIED_PRODUCTION_MAPPING' if mapping_ok
                                                        else 'SUPPLIER_SKU_RESEARCH_ONLY')
                candidate['production_eligible'] = bool(mapping_ok)
                eligible.append(candidate)
            else:
                excluded.append({
                    'knowledge_material_id': candidate.get('knowledge_material_id'),
                    'canonical_material_id': canonical_id,
                    'reason': 'NOT_IN_SUPPLIER_RESEARCH_POOL_OR_VERIFIED_MAPPING',
                })
        eligible_ids = {item.get('canonical_material_id') for item in eligible}
        return {
            'supplier': supplier_id,
            'allowed_material_ids': sorted(mapped_ids | {x.get('canonical_material_id') for x in eligible if x.get('supplier_material_id') in research}),
            'candidate_material_ids': sorted(eligible_ids),
            'allowed_pool': eligible,
            'allowed_pool_count': len(eligible),
            'candidate_pool_count': len(eligible),
            'excluded_candidates': excluded,
            'mapping_record_count': len(mappings),
            'registry_status': self.registry.get('registry_status', 'UNKNOWN'),
            'registry_errors': list(self.registry.get('errors', [])),
            'coverage_status': 'AVAILABLE' if eligible else 'SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT',
        }

    def resolve(self, canonical_id, *, manual_override=None, supplier_material_id=None):
        supplier_id = getattr(self, 'supplier_id', 'LIN_YUAN')
        registry_path = self.registry_path
        base = {'canonical_material_id': canonical_id, 'status': 'UNRESOLVED', 'supplier': supplier_id, 'supplier_product_id': None, 'supplier_product_name': None, 'supplied_concentration': None, 'concentration_unit': None, 'supplied_form': None, 'carrier_or_solvent': None, 'purity_assay': None, 'purity_unit': None, 'purity_requirement': 'UNKNOWN', 'mapping_authority': None, 'confidence': 0.0, 'data_origin': 'UNKNOWN', 'provenance': {}, 'runtime_location_metadata': {'registry_source': str(registry_path) if registry_path else None}, 'unresolved_reason': 'NO_VERIFIED_MAPPING'}
        if canonical_id and (canonical_id.startswith('LIN_YUAN:') or canonical_id in self.bridge_by_canonical):
            mid = canonical_id.split(':', 1)[1] if canonical_id.startswith('LIN_YUAN:') else self.bridge_by_canonical[canonical_id]['supplier_material_id']
            if supplier_material_id is not None:
                expected = self.research_bridge.get(supplier_material_id, {}).get('canonical_material_id', f'LIN_YUAN:{supplier_material_id}')
                if expected != canonical_id: return {**base, 'unresolved_reason':'SUPPLIER_IDENTITY_PAIR_MISMATCH'}
                mid = supplier_material_id
            item = self.research_materials.get(mid)
            if item:
                return {**base, 'status': 'RESEARCH_ONLY', 'supplier': supplier_id, 'supplier_product_id': mid,
                        'supplier_material_id': mid, 'supplier_product_name': item.get('identity', {}).get('name'),
                        'mapping_authority': 'RESEARCH_GRADE_IDENTITY_BRIDGE', 'confidence': 1.0,
                        'data_origin': 'LIN_YUAN_MATERIAL_INTELLIGENCE', 'provenance': item.get('provenance', {}),
                        'unresolved_reason': 'PRODUCTION_SPECIFICATION_REQUIRED'}
        if self.registry['errors'] and not self.research_materials:
            return {**base, 'authority_errors': self.registry['errors']}
        rows = [r for r in self.registry['records'] if r['canonical_material_id'] == canonical_id and r.get('supplier_id') == supplier_id]
        if len(rows) > 1:
            return {**base, 'unresolved_reason': 'AMBIGUOUS_VERIFIED_MAPPING'}
        if not rows:
            return base
        r = rows[0]
        if manual_override and manual_override != r['supplier_sku']:
            return {**base, 'unresolved_reason': 'OVERRIDE_NOT_AUTHORIZED'}
        fraction, error = normalize_concentration(r['supplied_concentration'], r['concentration_unit'])
        if error:
            return {**base, 'unresolved_reason': error}
        return {**base, 'status': 'RESOLVED', 'supplier': r['supplier_name'], 'supplier_product_id': r['supplier_sku'], 'supplier_product_name': r['supplier_product_name'], 'supplied_concentration': str(fraction), 'concentration_unit': 'fraction', 'supplied_form': r['supplied_form'], 'carrier_or_solvent': r['carrier_or_solvent'], 'purity_assay': r['purity_or_assay'], 'purity_or_assay': r['purity_or_assay'], 'purity_unit': r['purity_unit'], 'purity_requirement': r.get('purity_requirement', 'UNKNOWN'), 'mapping_authority': r['authority'], 'confidence': 1.0, 'data_origin': r['data_origin'], 'provenance': r['provenance'], 'authority_record': r, 'unresolved_reason': None}
