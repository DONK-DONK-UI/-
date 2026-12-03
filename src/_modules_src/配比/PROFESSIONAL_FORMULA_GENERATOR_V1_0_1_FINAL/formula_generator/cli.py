"""Command-line interface for generation, validation and explanation."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .engine import explain_candidate, generate_formula, validate_candidate


def _load(path: str):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def main(argv=None):
    parser = argparse.ArgumentParser(prog="formula_generator")
    sub = parser.add_subparsers(dest="command", required=True)
    gen = sub.add_parser("generate")
    gen.add_argument("request")
    val = sub.add_parser("validate")
    val.add_argument("candidate")
    val.add_argument("architecture")
    exp = sub.add_parser("explain")
    exp.add_argument("candidate")
    args = parser.parse_args(argv)
    if args.command == "generate":
        result = generate_formula(_load(args.request))
    elif args.command == "validate":
        result = validate_candidate(_load(args.candidate), _load(args.architecture))
    else:
        result = explain_candidate(_load(args.candidate))
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0 if result.get("status") not in {"FAIL", "INVALID_INPUT", "CONSTRAINT_INFEASIBLE"} else 1


if __name__ == "__main__":
    raise SystemExit(main())
