from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from .conversion import build_weighing_formula, convert_as_supplied
from .frozen import FrozenModules
from .gate import evaluate_production_gate
from .formula_gate import evaluate_formula_production_gate, evaluate_production_readiness
from .batch import evaluate_batch_validation
from .identity import IdentityResolver
from .safety import evaluate_safety
from .supplier import LinYuanSupplierResolver
from .utils import file_hash, read_json, stable_hash, utc_now
from .batch import load_tolerance_policy
from .authority import load_verified_production_registry
from .numeric_plausibility import evaluate_numeric_plausibility
from .supplier_knowledge import project_handoff


PACKAGE_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class PipelineConfig:
    mode: str = "RESEARCH"
    supplier: str = "LIN_YUAN"
    batch_mass_g: Decimal = Decimal("100")
    run_timestamp: str | None = None
    vendor_root: Path = PACKAGE_ROOT / "vendor" / "frozen"
    identity_registry: Path = PACKAGE_ROOT / "config" / "identity_crosswalk.json"
    supplier_registry: Path = PACKAGE_ROOT / "config" / "supplier_mappings.json"
    safety_registry: Path = PACKAGE_ROOT / "config" / "safety_evidence.json"
    batch_registry: Path = PACKAGE_ROOT / "config" / "batch_validations.json"
    application_category: str | None = None
    batch_tolerance_policy_path: Path | None = None
    authority_store_path: Path | None = None
    allow_test_authority: bool = False

    def __post_init__(self) -> None:
        if self.mode not in {"RESEARCH", "STRICT_PRODUCTION", "TEST_AUTHORIZED_COMPLETE_PATH"}:
            raise ValueError("MODE_MUST_BE_RESEARCH_OR_STRICT_PRODUCTION")
        if self.supplier != "LIN_YUAN" and self.mode != 'TEST_AUTHORIZED_COMPLETE_PATH':
            raise ValueError("UNSUPPORTED_SUPPLIER")
        if self.mode == "STRICT_PRODUCTION" and self.allow_test_authority:
            raise ValueError("STRICT_PRODUCTION_FORBIDS_TEST_AUTHORITY")
        if self.allow_test_authority and self.mode != "TEST_AUTHORIZED_COMPLETE_PATH":
            raise ValueError("TEST_AUTHORITY_REQUIRES_EXPLICIT_SIMULATION_MODE")
        if not self.batch_mass_g.is_finite() or self.batch_mass_g <= 0:
            raise ValueError("BATCH_MASS_MUST_BE_POSITIVE")


def _shared_targets(feeling: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {"dimension_id": item["dimension"], "band": item["value"], "polarity": "decrease" if item['value'] == 'LOW' else "increase", "required": True}
        for item in feeling.get("dimensions", [])
        if item.get("value") in {"LOW", "MEDIUM", "HIGH"}
    ]


def _band_objectives(feeling: dict[str, Any], architecture: dict[str, Any], mapped_targets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Translate ordinal Feeling bands into relative solver emphasis.

    The factors are deliberately not percentages and never change polarity.
    They only let the existing allocator distinguish a low, medium, or high
    target when selecting among already-supported material candidates.
    """
    factors = {"LOW": Decimal("0.75"), "MEDIUM": Decimal("1.00"), "HIGH": Decimal("1.25")}
    bands = {item.get("dimension"): factors.get(item.get("source_band")) for item in mapped_targets if item.get("source_band") in factors}
    objectives = []
    for material in architecture.get("selected_materials", []):
        dimensions = set(material.get("supports_dimensions", [])) | set(material.get("matched_dimensions", [])) | set(material.get("target_dimensions", []))
        covered = [bands[dimension] for dimension in dimensions if dimension in bands]
        if not covered:
            continue
        factor = sum(covered, Decimal("0")) / Decimal(len(covered))
        # Research-grade supplier matches retain different capability strengths.
        # A low target suppresses stronger contributors; a high target emphasizes
        # them. This keeps ordinal Feeling meaningful without inventing doses.
        strength = Decimal(str(material.get("research_match", {}).get("strength", "0.5")))
        strength = max(Decimal("0"), min(Decimal("1"), strength))
        source_bands = [item.get("source_band") for item in mapped_targets if item.get("dimension") in dimensions]
        if "HIGH" in source_bands:
            factor *= Decimal("0.80") + Decimal("0.40") * strength
        elif "LOW" in source_bands:
            factor *= Decimal("1.20") - Decimal("0.40") * strength
        objectives.append({"type": "TARGET_BAND_WEIGHT", "members": [material["knowledge_material_id"]], "factor": str(factor.quantize(Decimal("0.0001"))), "target_bands": sorted({item.get("source_band") for item in mapped_targets if item.get("dimension") in dimensions and item.get("source_band") in factors}), "prescriptive": False, "semantics": "RELATIVE_FEELING_TARGET_EMPHASIS"})
    return objectives


def run_perfumery_pipeline(input_data: dict[str, Any], config: PipelineConfig, *, provider: Any) -> dict[str, Any]:
    timestamp = config.run_timestamp or utc_now()
    simulation = config.mode == "TEST_AUTHORIZED_COMPLETE_PATH"
    generation_mode = "STRICT_PRODUCTION" if simulation else config.mode
    run_id = "SPR-" + stable_hash({"input": input_data, "mode": config.mode, "supplier": config.supplier, "batch_mass_g": str(config.batch_mass_g), "identity_registry":file_hash(config.identity_registry), "supplier_registry":file_hash(config.supplier_registry)})[:20].upper()
    trace: list[dict[str, Any]] = []
    from .authority import load_authority_context
    authority_context=load_authority_context(config.authority_store_path, allow_test=simulation)
    tolerance_policy=None; tolerance_result={'status':'BATCH_TOLERANCE_POLICY_REQUIRED','errors':['BATCH_TOLERANCE_POLICY_REQUIRED']}
    if config.batch_tolerance_policy_path:
        tolerance_policy,tolerance_result=load_tolerance_policy(config.batch_tolerance_policy_path, authority_context=authority_context)

    def record(name: str, version: str, stage_input: Any, stage_output: Any, status: str = "PASS", warnings: list[str] | None = None) -> None:
        trace.append({
            "module_name": name,
            "module_version": version,
            "input_hash": stable_hash(stage_input),
            "output_hash": stable_hash(stage_output),
            "timestamp": timestamp,
            "status": status,
            "warnings": warnings or [],
        })

    frozen = FrozenModules(config.vendor_root)
    try:
        feeling = frozen.data_to_feeling(input_data, provider)
        record("DATA_TO_FEELING", "1.0.1", input_data, feeling)

        shared_targets = _shared_targets(feeling)
        mapped_targets, mapping_trace, mapping_unknowns = frozen.map_shared_targets(shared_targets)
        mapping_output = {"targets": mapped_targets, "trace": mapping_trace, "unknowns": mapping_unknowns}
        record("FEELING_24D_TO_KE_40D", "1.0.0", shared_targets, mapping_output, "PASS" if mapped_targets else "BLOCKED")

        knowledge = frozen.query_knowledge(mapped_targets) if mapped_targets else {"status": "INSUFFICIENT_EVIDENCE", "material_candidates": []}
        record("KNOWLEDGE_LAYER", "4.7.2", mapped_targets, knowledge, "PASS" if mapped_targets else "BLOCKED")

        identity = IdentityResolver(config.identity_registry, authority_context)
        knowledge_ids = [item["material_id"] for item in knowledge.get("material_candidates", [])]
        crosswalk, identity_results = identity.verified_crosswalk(knowledge_ids)
        record("IDENTITY_RESOLUTION", identity.version, knowledge_ids, identity_results, "PASS" if identity_results and len(crosswalk) == len(identity_results) else "BLOCKED")

        supplier = LinYuanSupplierResolver(
            config.supplier_registry,
            config.vendor_root / "lin_yuan" / "identity" / "identity_index.json",
            config.vendor_root / "lin_yuan" / "inventory" / "master_inventory.json",
            authority_context=authority_context,
            supplier_id=config.supplier,
            knowledge_connection=frozen.knowledge.conn,
        )
        database_path = config.vendor_root / "knowledge_system" / "database" / "perfumery_knowledge_core_v4_7_1.sqlite3"
        handoff = frozen.adapt_ke_output(
            knowledge,
            shared_targets,
            mapping_trace=mapping_trace,
            mapping_unknowns=mapping_unknowns,
            canonical_crosswalk=crosswalk,
            source_database_sha256=file_hash(database_path),
            source_query={"targets": mapped_targets},
            generated_at=timestamp,
        )
        # First evaluate the complete supplier sensory catalog. This makes every
        # Lin Yuan SKU available to the Feeling/material retrieval stage while
        # preserving a stricter evidence/identity gate for actual formula entry.
        supplier_input_text = input_data.get('content', '') if isinstance(input_data, dict) else ''
        sensory_candidates = supplier.match_sensory_materials(
            feeling, input_text=supplier_input_text, limit=len(supplier.sensory_materials)
        ) if config.supplier == 'LIN_YUAN' else []
        sensory_summary = {
            'supplier': config.supplier,
            'catalog_count': len(supplier.sensory_materials) if config.supplier == 'LIN_YUAN' else 0,
            'callable_count': len(supplier.callable_sensory_materials) if config.supplier == 'LIN_YUAN' else 0,
            'ranked_count': len(sensory_candidates),
            'top_matches': [
                {
                    'supplier_material_id': item.get('supplier_material_id'),
                    'score': item.get('retrieval_score'),
                    'matched_dimensions': item.get('matched_dimensions', []),
                    'sensory_confidence': item.get('sensory_confidence'),
                    'formula_search_eligible': item.get('formula_search_eligible') is True,
                }
                for item in sensory_candidates[:40]
            ],
        }
        record('SUPPLIER_SENSORY_RETRIEVAL', '3.0.0', feeling, sensory_summary,
               'PASS' if sensory_candidates else 'BLOCKED')

        # The professional formula path is intentionally stricter than sensory
        # retrieval. Fixed oils/carriers, identity conflicts, and research-only
        # supplier-name profiles remain visible to Feeling matching without being
        # silently promoted to active fragrance ingredients.
        research_candidates = supplier.match_research_materials(
            feeling, mapped_targets, input_text=supplier_input_text,
        ) if config.supplier == 'LIN_YUAN' else []
        handoff['supplier_sensory_matching'] = sensory_summary
        if research_candidates:
            # Unsupported global KE dimensions can still be represented by the
            # supplier-scoped adapter. They remain explicitly partial rather
            # than being treated as global Knowledge facts.
            known_sources = {x.get('mapping_source_dimension_id') for x in mapped_targets}
            for target in shared_targets:
                if target.get('dimension_id') not in known_sources:
                    mapped_targets.append({
                        'dimension': target.get('dimension_id'), 'polarity': target.get('polarity', 'increase'),
                        'mapping_source_dimension_id': target.get('dimension_id'), 'mapping_type': 'SUPPLIER_SCOPED_24D',
                        'source_band': target.get('band'), 'target': None,
                    })
            handoff['feeling_target']['mapped_ke_target_40d'] = mapped_targets
            handoff['material_candidates'] = research_candidates
            handoff['supplier_material_matching'] = {
                'supplier': config.supplier,
                'status': 'RESEARCH_MATCHED',
                'candidate_count': len(research_candidates),
                'ranking': [
                    {'supplier_material_id': item['supplier_material_id'], 'score': item['retrieval_score'],
                     'matched_dimensions': item['matched_dimensions'], 'knowledge_coverage': item['knowledge_coverage']}
                    for item in research_candidates
                ],
            }
            handoff = project_handoff(handoff, research_candidates)
        supplier_pool = supplier.allowed_material_pool(handoff.get("material_candidates", []))
        handoff["material_candidates"] = supplier_pool["allowed_pool"]
        required_targets = {item['dimension'] for item in mapped_targets}
        supported_targets = {dimension for candidate in supplier_pool['allowed_pool'] for dimension in candidate.get('matched_dimensions', [])}
        supplier_pool['uncovered_targets'] = sorted(required_targets - supported_targets)
        # Partial Feeling coverage is a valid research result. It is reported in
        # the handoff and production review, but must not erase a usable digital
        # formula when the supplier has verified candidates.
        if supplier_pool['uncovered_targets'] and not supplier_pool['allowed_pool']:
            supplier_pool['coverage_status'] = 'SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT'
        allowed_ke_ids = {item['knowledge_material_id'] for item in supplier_pool['allowed_pool']}
        # Material-bearing evidence reaches Architecture only when every referenced
        # material belongs to this supplier's admitted candidate universe.
        def in_scope(item):
            payload = item.get('raw_payload') or item.get('payload') or {}
            ids = {payload[k] for k in ('material_id','material_a','material_b') if payload.get(k)}
            return bool(ids) and ids <= allowed_ke_ids
        for key in ('supported_interactions','combination_candidates'):
            handoff[key] = [item for item in handoff.get(key,[]) if in_scope(item)]
        handoff['accord_candidates'] = []
        for key,value in handoff.get('observational_constraints',{}).items():
            if isinstance(value,list):
                handoff['observational_constraints'][key] = [item for item in value if in_scope(item)]
        handoff["supplier_constraint"] = {
            "supplier": config.supplier,
            "stage": "BEFORE_ARCHITECTURE_AND_FORMULA_GENERATION",
            "allowed_material_ids": supplier_pool["allowed_material_ids"],
            "allowed_pool_count": supplier_pool["allowed_pool_count"],
            "research_bridge_count": len(supplier.research_bridge),
            "research_bridge_status": "EXACT_IDENTITY_ONLY" if supplier.research_bridge else "NONE",
            "candidate_pool_count": supplier_pool["candidate_pool_count"],
            "excluded_candidates": supplier_pool["excluded_candidates"],
            "coverage_status": supplier_pool["coverage_status"],
            "uncovered_targets": supplier_pool['uncovered_targets'],
        }
        record("SUPPLIER_SEARCH_SPACE_CONSTRAINT", supplier.version, knowledge, supplier_pool, "PASS" if supplier_pool["coverage_status"] == "AVAILABLE" else "BLOCKED")
        handoff_validation = frozen.validate_handoff(handoff, generation_mode)
        record("KNOWLEDGE_TO_FORMULA_HANDOFF", "1.0.0", knowledge, handoff, handoff_validation["status"], handoff_validation.get("warnings"))

        if supplier_pool["coverage_status"] != "AVAILABLE":
            architecture = {
                "architecture_id": f"BLOCKED-{run_id}",
                "architecture_version": "1.0.1",
                "mode": generation_mode,
                "selected_materials": [],
                "rejected_materials": [],
                "deferred_materials": [],
                "generator_constraints": [],
                "architecture_status": "SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT",
                "production_eligible": False,
                "supplier_constraint": handoff["supplier_constraint"],
            }
            architecture_validation = {"status": "BLOCKED", "errors": ["SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT"], "warnings": []}
        else:
            # Keep runtime accords bounded while retaining AUTO's unrestricted
            # semantics for direct Knowledge/architecture callers and fixtures.
            architecture = frozen.build_architecture_plan(handoff, mode=generation_mode, complexity_policy="STANDARD", generated_at=timestamp)
            architecture_validation = frozen.validate_plan(architecture, handoff)
        record("PROFESSIONAL_FORMULA_ARCHITECTURE", "1.0.1", handoff, architecture, architecture_validation["status"], architecture_validation.get("warnings"))

        band_objectives = _band_objectives(feeling, architecture, mapped_targets)
        if supplier_pool["coverage_status"] != "AVAILABLE":
            formula_result = {
                "result_version": "1.0.1",
                "status": "SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT",
                "candidate": None,
                "diagnostics": [{"reason": "SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT", "supplier": config.supplier, "allowed_pool_count": supplier_pool["allowed_pool_count"], "candidate_pool_count": supplier_pool["candidate_pool_count"]}],
                "supplier_constraint": handoff["supplier_constraint"],
                "validation": {"status": "BLOCKED", "errors": ["SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT"]},
            }
        else:
            formula_result = frozen.generate_formula({"generation_mode": generation_mode, "architecture": architecture, "handoff": handoff, "supplier_allowed_material_ids": supplier_pool["allowed_material_ids"], "numeric_overrides": {"soft_objectives": band_objectives}})
        formula_result.setdefault("band_semantics", {"objectives": band_objectives, "factor_policy": {"LOW": "0.75", "MEDIUM": "1.00", "HIGH": "1.25"}, "claim": "RELATIVE_TARGET_EMPHASIS_NOT_FORMULA_PERCENTAGE"})
        canonical_formula = formula_result.get("candidate") or {
            "formula_basis": "CANONICAL_CONCENTRATE_W_W_100",
            "ingredients": [],
            "total_percentage": "0.0000",
            "candidate_status": formula_result.get("status", "BLOCKED"),
            "production_eligible": False,
        }
        canonical_formula["formula_id"] = canonical_formula.get("formula_candidate_id") or run_id
        canonical_formula["version"] = canonical_formula.get("formula_candidate_version", "1")
        numeric_plausibility = evaluate_numeric_plausibility(canonical_formula, architecture)
        canonical_formula["numeric_plausibility"] = numeric_plausibility
        formula_validation = formula_result.get("validation", {"status": "BLOCKED", "errors": [formula_result.get("status", "NO_FORMULA")]})
        record("PROFESSIONAL_FORMULA_GENERATOR", "1.0.2", architecture, formula_result, formula_validation.get("status", "BLOCKED"))

        supplier_formula = [supplier.resolve(item.get("canonical_material_id"), supplier_material_id=item.get("supplier_material_id")) for item in canonical_formula.get("ingredients", [])]
        record("LIN_YUAN_SUPPLIER_RESOLVER", supplier.version, canonical_formula, supplier_formula, "PASS" if supplier_formula and all(x["status"] == "RESOLVED" for x in supplier_formula) else "BLOCKED")

        as_supplied = convert_as_supplied(canonical_formula, supplier_formula)
        if canonical_formula.get('ingredients') and any(x.get('status') == 'RESEARCH_ONLY' for x in supplier_formula):
            as_supplied['status'] = 'REVIEW_REQUIRED'
            as_supplied['review_reasons'] = ['SUPPLIED_CONCENTRATION_UNKNOWN', 'SUPPLIED_FORM_UNKNOWN', 'CARRIER_OR_SOLVENT_UNKNOWN']
        record("AS_SUPPLIED_CONVERSION", "1.0.0", {"formula": canonical_formula, "supplier": supplier_formula}, as_supplied, as_supplied["status"])
        weighing = build_weighing_formula(as_supplied, config.batch_mass_g)
        record("ACTUAL_WEIGHING_FORMULA", "1.0.0", as_supplied, weighing, weighing["status"])
        safety = evaluate_safety(canonical_formula, config.safety_registry, application_category=config.application_category, supplier_records=supplier_formula, authority_context=authority_context)
        record("SAFETY_COMPLIANCE_GATE", "1.0.0", canonical_formula, safety, safety["status"])

        formula_version = canonical_formula["version"]
        batch_registry = load_verified_production_registry("batch", config.batch_registry, authority_context)
        batch_records = batch_registry["raw_records"]
        batch_validation = evaluate_batch_validation(batch_records, formula_version, formula=canonical_formula, supplier_formula=supplier_formula, tolerance_policy=tolerance_policy, authority_context=authority_context)
        batch_validation['tolerance_policy_authority']=tolerance_result
        formula_production_gate = evaluate_formula_production_gate({
            "canonical_formula": canonical_formula,
            "digital_formula_status": "SUCCESS" if canonical_formula.get('ingredients') and formula_validation.get('status') == 'PASS' and numeric_plausibility.get('status') != 'FAIL' else "BLOCKED",
            "formula_numeric_status": numeric_plausibility["status"],
            "band_semantics": formula_result.get("band_semantics", {"objectives": band_objectives, "factor_policy": {"LOW": "0.75", "MEDIUM": "1.00", "HIGH": "1.25"}, "claim": "RELATIVE_TARGET_EMPHASIS_NOT_FORMULA_PERCENTAGE"}),
            "identity_resolution": identity_results,
            "supplier_formula": supplier_formula,
            "safety_status": safety,
            "safety_evidence": safety.get("evidence_records", []),
            "batch_validation": batch_validation,
            "provenance": {"identity_registry": str(config.identity_registry)},
            "pipeline_trace": trace,
        })

        unresolved: list[dict[str, Any]] = []
        for kind, registry in (("IDENTITY", identity.registry), ("SUPPLIER", supplier.registry), ("BATCH", batch_registry)):
            unresolved.extend({"type": kind, "blocking": True, "reason": error} for error in registry["errors"])
        unresolved.extend({"type": "IDENTITY", "blocking": True, **item} for item in identity_results if item.get("review_status") != "VERIFIED")
        unresolved.extend({"type": "SUPPLIER", "blocking": item.get('status') not in {'RESOLVED', 'RESEARCH_ONLY'}, **item} for item in supplier_formula if item.get("status") not in {'RESOLVED', 'RESEARCH_ONLY'})
        if supplier_pool["coverage_status"] != "AVAILABLE":
            unresolved.append({"type": "SUPPLIER", "blocking": True, "reason": "SUPPLIER_MATERIAL_COVERAGE_INSUFFICIENT", "supplier": config.supplier, "allowed_pool_count": supplier_pool["allowed_pool_count"]})
        unresolved.extend({"type": "CONVERSION", "blocking": True, **item} for item in as_supplied.get("unresolved", []))
        unresolved.extend({"type": "SAFETY", "blocking": True, "reason": reason} for reason in safety.get("reasons", []))
        unresolved.extend({"type": "HANDOFF_UNKNOWN", "blocking": item.get("blocking", False), **item} for item in handoff.get("unknowns", []))

        result = {
            "result_type": "SUNSHINE_PERFUMER_RESULT",
            "result_version": "1.1.0",
            "run_metadata": {"run_id": run_id, "mode": config.mode, "timestamp": timestamp, "deterministic_run_id": True},
            "input": {"original": input_data, "sha256": stable_hash(input_data)},
            "feeling": feeling,
            "knowledge": knowledge,
            "identity_resolution": identity_results,
            "handoff": handoff,
            "supplier_constraint": handoff.get("supplier_constraint", {}),
            "supplier_constraint_status": supplier_pool["coverage_status"],
            "architecture": architecture,
            "canonical_formula": canonical_formula,
            "digital_formula_status": "SUCCESS" if canonical_formula.get('ingredients') and formula_validation.get('status') == 'PASS' and numeric_plausibility.get('status') != 'FAIL' else "BLOCKED",
            "formula_numeric_status": numeric_plausibility["status"],
            "numeric_plausibility": numeric_plausibility,
            "band_semantics": formula_result.get("band_semantics", {"objectives": band_objectives, "factor_policy": {"LOW": "0.75", "MEDIUM": "1.00", "HIGH": "1.25"}, "claim": "RELATIVE_TARGET_EMPHASIS_NOT_FORMULA_PERCENTAGE"}),
            "supplier_formula": supplier_formula,
            "as_supplied_formula": as_supplied,
            "as_supplied_status": "READY" if as_supplied.get('status') == 'VALID' else "REVIEW_REQUIRED",
            "weighing_formula": weighing,
            "safety_status": safety,
            "batch_validation": batch_validation,
            "formula_production_gate": formula_production_gate,
            "production_status": {},
            "warnings": sorted(set(feeling.get("warnings", []) if all(isinstance(x, str) for x in feeling.get("warnings", [])) else [str(x) for x in feeling.get("warnings", [])])),
            "unresolved_items": unresolved,
            "provenance": {
                "identity_registry": str(config.identity_registry),
                "supplier_registry": str(config.supplier_registry),
                "safety_registry": str(config.safety_registry),
                "batch_registry": str(config.batch_registry),
                "frozen_vendor_root": str(config.vendor_root),
            },
            "contract_status": {"handoff": handoff_validation, "architecture": architecture_validation, "formula": formula_validation},
            "pipeline_trace": trace,
        }
        result["production_status"] = evaluate_production_gate(result)
        result["production_readiness_gate"] = evaluate_production_readiness(result)
        result["production_status"]["production_ready"] = result["production_status"]["production_ready"] and result["production_readiness_gate"]["production_ready"]
        result["production_status"]["blocking_reasons"] = sorted(set(result["production_status"]["blocking_reasons"] + result["production_readiness_gate"]["blocking_reasons"]))
        record("PRODUCTION_GATE", "1.0.0", result["contract_status"], result["production_status"], "PASS" if result["production_status"]["production_ready"] else "BLOCKED")
        result["pipeline_trace"] = trace
        internal = evaluate_production_gate({**result, 'formula_production_gate': {**result['formula_production_gate'], 'production_ready': result['formula_production_gate'].get('internal_calculation_ready', False)}})
        result['simulation_status'] = {'simulated_production_pass': simulation and internal['production_ready'], 'real_production_pass': result['production_status']['production_ready'] and not simulation, 'internal_checks': internal['checks']}
        if simulation:
            result['production_status']['production_ready'] = False
        result["status"] = "FAILED" if not canonical_formula['ingredients'] else "PRODUCTION_READY" if result["production_status"]["production_ready"] else "COMPLETED_WITH_BLOCKS"
        result['software_formula_validation'] = 'PASS' if canonical_formula['ingredients'] and formula_validation.get('status')=='PASS' else 'FAIL'
        result['physical_olfactory_validation'] = 'NOT_YET_PERFORMED'
        return result
    finally:
        frozen.close()
