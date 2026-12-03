"""Rebuild the Lin Yuan 473-SKU sensory layer without erasing research enrichment.

The authoritative v3 build has two passes:
1) complete_302_sensory_profiles.py enriches the 302 rows that lacked packaged odor evidence,
   preserving provenance and explicit confidence;
2) finalize_473_sensory_profiles.py maps the 30 direct-evidence rows that previously had
   odor phrases but no controlled 24D dimensions.

Unsupported dimensions remain UNKNOWN. Production authority is never inferred.
"""
from __future__ import annotations
import runpy
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
for script in ('complete_302_sensory_profiles.py','finalize_473_sensory_profiles.py'):
    runpy.run_path(str(ROOT/'tools'/script), run_name='__main__')
