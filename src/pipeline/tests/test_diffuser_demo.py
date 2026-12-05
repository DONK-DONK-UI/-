from decimal import Decimal
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest


PIPELINE = Path(__file__).resolve().parents[1]
LIBRARY_PATH = PIPELINE / "fixtures" / "diffuser-demo" / "DEMO_DIFFUSER_LIBRARY.json"
CATALOG = json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))["profiles"]
CASES = {
    "清冷低甜木质": dict(coolness="HIGH", woodiness="HIGH", sweetness="LOW", dryness="HIGH"),
    "海风柑橘": dict(freshness="HIGH", openness="HIGH", wetness="HIGH", brightness="HIGH"),
    "暖甜桂花": dict(warmth="HIGH", floral="HIGH", sweetness="HIGH", richness="HIGH"),
    "微醺玫瑰": dict(floral="HIGH", intimacy="HIGH", darkness="HIGH", sweetness="MEDIUM"),
    "静谧白茶": dict(calmness="HIGH", transparency="HIGH", softness="HIGH", sweetness="LOW"),
}


def run_cli(operation, **inputs):
    env = {
        **os.environ,
        "SUNSHINE_LIBRARY_MODE": "demo",
        "SUNSHINE_MODULES": str(PIPELINE / "unavailable-external-modules"),
    }
    process = subprocess.run(
        [sys.executable, "-B", str(PIPELINE / "run.py")],
        input=json.dumps({"op": operation, **inputs}, ensure_ascii=False),
        encoding="utf-8", capture_output=True, check=True, timeout=30, env=env,
    )
    return json.loads(process.stdout)


class DiffuserDemoTests(unittest.TestCase):
    def test_five_offline_cases(self):
        for name, axes in CASES.items():
            with self.subTest(name=name):
                response = run_cli("pipeline", feeling=axes, disclosure="full")
                self.assertTrue(response["ok"], response.get("error"))
                self.assertEqual(response["timings"]["model"], "caller_supplied")
                self.assertEqual(response["timings"]["interpret_ms"], 0)
                self.assertEqual(len(response["feeling"]), 24)
                self.assertEqual(response["diffuser_readiness"], {"status": "demo_only", "batch_guides": []})
                self.assertFalse(response["certificate"]["boundary"]["productionEligible"])
                self.assertEqual(response["certificate"]["boundary"]["libraryMode"], "demo")
                self.assertEqual(response["executionAudit"]["librarySnapshot"]["file"], LIBRARY_PATH.name)
                result = response["result"]
                self.assertEqual(result["status"], "FORMULA_RESEARCH_ONLY")
                self.assertEqual(result["validation"]["status"], "PASS")
                ingredients = result["candidate"]["ingredients"]
                self.assertGreaterEqual(len(ingredients), 4)
                self.assertEqual(sum(Decimal(item["percentage_w_w"]) for item in ingredients), Decimal("100.00"))
                for item in ingredients:
                    profile = CATALOG[item["knowledge_material_id"]]
                    minimum, maximum = map(Decimal, profile["demo_pct_bounds"])
                    ratio = Decimal(item["percentage_w_w"])
                    self.assertTrue(minimum <= ratio <= maximum)
                    if axes.get("sweetness") == "LOW":
                        self.assertNotEqual(profile["sweetness_level"], "HIGH")

    def test_low_sweetness_and_avoid_tags_filter_before_ranking(self):
        raw = {"dimensions": [{"dimension": "sweetness", "value": "LOW"},
                              {"dimension": "coolness", "value": "HIGH"}]}
        result = run_cli("match", feeling=raw, avoid_tags=["aquatic"], limit=3)
        self.assertEqual(len(result["matches"]), 3)
        for match in result["matches"]:
            profile = CATALOG[match["supplier_material_id"]]
            self.assertNotEqual(profile["sweetness_level"], "HIGH")
            self.assertNotIn("aquatic", profile["avoid_tags"])

    def test_coolness_alone_does_not_forbid_sweetness(self):
        axes = dict(coolness="HIGH", sweetness="HIGH")
        intended = run_cli("match", feeling=axes, text="清冷，保留甜感")
        self.assertIn("DEMO-D06", {item["supplier_material_id"] for item in intended["matches"]})
        avoided = run_cli("match", feeling=axes, text="清冷，不要甜")
        self.assertTrue(avoided["matches"])
        for item in avoided["matches"]:
            self.assertNotEqual(CATALOG[item["supplier_material_id"]]["sweetness_level"], "HIGH")

    def test_standalone_formulation_uses_the_same_bounds(self):
        feeling = CASES["清冷低甜木质"]
        arch = run_cli("architect", feeling=feeling)["architecture"]
        split = run_cli("formulate", architecture=arch)
        combined = run_cli("pipeline", feeling=feeling, disclosure="full")
        self.assertEqual(split["status"], "FORMULA_RESEARCH_ONLY")
        self.assertEqual(split["candidate"]["ingredients"], combined["result"]["candidate"]["ingredients"])

    def test_infeasible_constraints_do_not_issue_certificate(self):
        result = run_cli("pipeline", feeling={"woodiness": "HIGH"}, min_count=2, max_count=2)
        self.assertFalse(result["ok"])
        self.assertEqual(result["stage"], "formulate")
        self.assertEqual(result["result"]["status"], "CONSTRAINT_INFEASIBLE")
        self.assertIsNone(result["result"]["candidate"])
        self.assertNotIn("certificate", result)

    def test_public_result_only_carries_demo_marker_and_certificate(self):
        result = run_cli("pipeline", feeling=CASES["海风柑橘"])
        self.assertTrue(result["ok"])
        self.assertEqual(result["library_mode"], "demo")
        for key in ("architecture", "result", "executionAudit", "diffuser_readiness"):
            self.assertNotIn(key, result)
        serialized = json.dumps(result, ensure_ascii=False)
        for private in ("DEMO-D02", "演示样本", "percentage_w_w", "batch_guides"):
            self.assertNotIn(private, serialized)

    def test_demo_uses_no_model_and_rejects_production(self):
        health = run_cli("health")
        self.assertTrue(health["ok"])
        self.assertEqual(health["cpa"]["status"], "disabled")
        for operation in ("interpret", "pipeline"):
            result = run_cli(operation, text="只提供文字")
            self.assertEqual(result["error"], "DEMO_REQUIRES_FEELING_VECTOR")
        for operation in ("formulate", "pipeline"):
            for mode in ("PRODUCTION", "STRICT_PRODUCTION"):
                result = run_cli(operation, feeling=CASES["静谧白茶"], generation_mode=mode)
                self.assertEqual(result["error"], "DEMO_RESEARCH_ONLY")


if __name__ == "__main__":
    unittest.main()
