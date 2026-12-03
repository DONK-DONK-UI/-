# Full SUNSHINE integration patch

These files are integration patches extracted from the full SUNSHINE Core. They are **not** the standalone runtime entrypoint because the full project supplies additional modules (`authority`, `production_data`, etc.).

For this Lin Yuan-only package, use `runtime_integration/lin_yuan_runtime.py` and `validation/validate_lin_yuan_package.py`.

Important v4-compatible behavior carried by the patch:
- supplier-scoped digital research candidates no longer require canonical identity to be falsely marked VERIFIED;
- `identity_scope=SUPPLIER_SKU_ONLY` is preserved for unresolved canonical identity;
- functional/carrier rows are excluded from active Feeling/Formula matching;
- identity conflicts and unreadable supplier identities remain formula-blocked;
- evidence weight affects research ranking only and does not create production authority.

- v4 data guarantees that supplier-name-only inference is not admitted to Formula Search; ambiguous variants remain blocked by `supplier_scoped_formula_search_eligible=false`.
