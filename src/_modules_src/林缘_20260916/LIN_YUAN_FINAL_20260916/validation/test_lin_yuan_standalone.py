import unittest
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from runtime_integration.lin_yuan_runtime import LinYuanRuntime

class LinYuanStandaloneTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.rt=LinYuanRuntime(ROOT,library='LIN_YUAN_473_SENSORY_PROFILES.json')
    def test_counts(self):
        self.assertEqual(len(self.rt.catalog),473)
        self.assertEqual(len(self.rt.formula_research_materials),self.rt.summary['supplier_scoped_formula_research_eligible'])
        self.assertEqual(len(self.rt.functional_materials),self.rt.summary['functional_or_carrier_excluded_from_active_matching'])
        self.assertEqual(len(self.rt.context_materials),18)
    def test_functional_not_active(self):
        functional=set(self.rt.functional_materials)
        self.assertTrue(functional.isdisjoint(self.rt.formula_research_materials))
        self.assertTrue(functional.isdisjoint(self.rt.sensory_materials))
    def test_unknown_is_not_low(self):
        for p in self.rt.catalog.values():
            for v in p['feeling_24d'].values():
                if v['value']=='UNKNOWN': self.assertIsNone(v['score'])
    def test_unresolved_supplier_sku_can_be_research_candidate_without_becoming_verified(self):
        rows=[p for p in self.rt.formula_research_materials.values() if p['canonical_identity_status']=='UNRESOLVED']
        self.assertTrue(rows)
        self.assertTrue(all(p['identity_scope']=='SUPPLIER_SKU_ONLY' for p in rows))
    def test_conflicts_block_formula(self):
        formula=set(self.rt.formula_research_materials)
        for mid,p in self.rt.catalog.items():
            if p['canonical_identity_status']=='CONFLICT': self.assertNotIn(mid,formula)
    def test_match_is_research_only(self):
        rows=self.rt.match({'freshness':'HIGH','greenness':'HIGH'},mode='formula_research',limit=20)
        self.assertTrue(rows)
        self.assertTrue(all(not x['production_eligible'] for x in rows))
    def test_no_supplier_name_only_material_enters_formula(self):
        self.assertTrue(all(p.get('research_evidence_tier')!='SUPPLIER_SKU_NAME_PROFESSIONAL_INFERENCE' for p in self.rt.formula_research_materials.values()))
    def test_ambiguous_birch_is_not_guessed(self):
        p=self.rt.get('LY-0378')
        self.assertFalse(p['supplier_scoped_formula_search_eligible'])
        self.assertFalse(p['feeling_match_eligible'])
        self.assertTrue(all(v['value']=='UNKNOWN' for v in p['feeling_24d'].values()))
    def test_safflower_is_functional_not_active(self):
        p=self.rt.get('LY-0391')
        self.assertEqual(p['callable_scope'],'FUNCTIONAL_ONLY')
        self.assertFalse(p['supplier_scoped_formula_search_eligible'])
    def test_sichuan_pepper_semantic_correction(self):
        p=self.rt.get('LY-0404')
        self.assertTrue(p.get('research_identity','').lower().startswith('zanthoxylum'))

class CoreLibraryTests(unittest.TestCase):
    def test_core_catalog(self):
        rt=LinYuanRuntime(ROOT,library='SUNSHINE_25_CORE_LIBRARY.json')
        self.assertEqual(len(rt.catalog),25)
        self.assertEqual(len(rt.formula_research_materials),25)
        self.assertTrue(rt.match({'freshness':'HIGH'},mode='formula_research'))

if __name__=='__main__': unittest.main()
