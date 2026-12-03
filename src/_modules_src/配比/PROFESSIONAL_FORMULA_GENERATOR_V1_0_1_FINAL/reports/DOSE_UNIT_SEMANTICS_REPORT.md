# Dose Unit Semantics Report

Scanned 227 real frozen dose observations across 10 fixtures. Compatibility totals: {'AMBIGUOUS_UNIT': 74, 'CONTEXT_ONLY': 4, 'MISSING_BASIS': 52, 'NON_CONVERTIBLE': 97}. Raw values, units, contexts and basis are preserved in `validation/REAL_DOSE_SEMANTICS_SCAN.json`.

| Raw unit | Count | Treatment |
|---|---:|---|
| % | 5 | basis/context gate required |
| % diluted solution | 4 | basis/context gate required |
| % of binary actives | 12 | basis/context gate required |
| <missing> | 8 | basis/context gate required |
| g | 8 | basis/context gate required |
| g/100g | 1 | basis/context gate required |
| mass% | 16 | basis/context gate required |
| mass% in MDJ composition | 24 | basis/context gate required |
| mass_percent | 37 | basis/context gate required |
| parts/100 | 4 | basis/context gate required |
| parts/1000 | 3 | basis/context gate required |
| percent as reported | 10 | basis/context gate required |
| ppm | 3 | basis/context gate required |
| ppm per component | 6 | basis/context gate required |
| source composition parts | 75 | basis/context gate required |
| wt% | 7 | basis/context gate required |
| wt.% | 4 | basis/context gate required |

No real record is assumed canonical percentage without explicit canonical weight-by-weight basis. Hot-plate mass is CONTEXT_ONLY; ambiguous percent, dilution, source composition and basis-less values do not become solver targets.
