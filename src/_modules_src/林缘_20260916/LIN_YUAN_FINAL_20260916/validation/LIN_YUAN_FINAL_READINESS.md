# LIN_YUAN Final Readiness — v4

Updated: 2026-09-16

## Decision

**PASS for supplier-scoped digital research Material Intelligence.**

**NOT production-ready.**

The v4 acceptance criterion is evidence quality, not artificial 473/473 Formula admission. Every Lin Yuan SKU is explicitly handled, but an ambiguous product is considered correctly processed when the ambiguity is represented and automatic Formula use is blocked rather than fabricated away.

## Verified counts

- Catalog: **473 / 473**
- Supplier-scoped Formula Research candidates: **369**
- Active/context Feeling-callable: **402**
- Functional/fixed/carrier: **61**
- Hydrosol/extract context-only: **18**
- Sensory/manual-review-only: **25**
- Supplier-name-only inference admitted to Formula Search: **0**
- Production Ready: **0**

## Formula-pool evidence

- Direct supplier/packaged odor evidence: **167**
- Exact public identity + professional research inference: **64**
- Existing material-specific public monograph: **84**
- New v4 material-specific public odor/aroma evidence: **21**
- New v4 material-specific public composition + professional sensory inference: **33**

Total: **369**.

## Critical regressions closed

- UNKNOWN is never converted to LOW.
- Functional/fixed oils do not enter active sensory or formula search.
- No supplier-name-only profile enters Formula Search.
- Generic/ambiguous Birch Oil is blocked and has no guessed 24D vector.
- `LY-0404 花椒油` is corrected to a Sichuan-pepper/Zanthoxylum research identity instead of the OCR “Chili oil” interpretation.
- Safflower oil is treated as fixed/functional.
- Canonical identity is never overwritten by a research identity hypothesis.
- Public research never becomes Lin Yuan batch, safety, IFRA, concentration or production authority.

## Verification

- `validation/validate_lin_yuan_package.py`: **PASS**, 0 errors, 0 warnings.
- `python -m unittest validation.test_lin_yuan_standalone -v`: **10 / 10 PASS**.
- `validation/deep_audit_v4.py`: **PASS**, 0 errors, 0 warnings; also checks formula evidence tiers, Birch/Safflower/Sichuan-pepper regressions, production gates, data consistency and obvious credential patterns.

## Remaining supplier-side requirements

`AS_SUPPLIED`, `SAFETY`, `PRODUCTION`, concentration, carrier, current specification, batch identity, COA, SDS, IFRA/regulatory documentation and physical olfactory validation remain `REVIEW_REQUIRED` until real Lin Yuan evidence is supplied.
