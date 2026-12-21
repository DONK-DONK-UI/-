"""Check local runtime inputs without sending a model request."""
import os, sys, shutil
from pathlib import Path
from importlib.metadata import version
root = Path(__file__).resolve().parents[1]
modules = Path(os.environ.get("SUNSHINE_MODULES") or root / "_modules_src")
if not shutil.which("node") or sys.version_info < (3,10):
    sys.exit("Need Node and Python 3.10+")
print("Pillow",version("Pillow"))
for rel in ("pipeline/run.py","pipeline/ai_custom_blend.py","server/index.ts","prompts"):
    if not (root / rel).exists():
        sys.exit("Missing "+rel)
for filename in ("lin_yuan_runtime.py","FEELING_ONTOLOGY.json","status_gate.py"):
    if not any(modules.rglob(filename)):
        sys.exit("Missing "+filename+"; set SUNSHINE_MODULES")
print("Runtime files located")
