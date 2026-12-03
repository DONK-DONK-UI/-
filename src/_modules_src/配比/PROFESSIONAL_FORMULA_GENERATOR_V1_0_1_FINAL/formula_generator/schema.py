"""Small offline JSON Schema subset validator used by this frozen release.

It implements the keywords used by the four bundled schemas and deliberately
has no network resolver.
"""

from __future__ import annotations

import re
from typing import Any


def _resolve(root: dict[str, Any], ref: str) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise ValueError("Only local schema references are supported")
    node: Any = root
    for part in ref[2:].split("/"):
        node = node[part.replace("~1", "/").replace("~0", "~")]
    return node


def validate(instance: Any, schema: dict[str, Any]) -> list[str]:
    errors: list[str] = []

    def walk(value: Any, rule: dict[str, Any], path: str) -> None:
        if "$ref" in rule:
            walk(value, _resolve(schema, rule["$ref"]), path)
            return
        if "const" in rule and value != rule["const"]:
            errors.append(f"{path}: expected constant {rule['const']!r}")
        if "enum" in rule and value not in rule["enum"]:
            errors.append(f"{path}: value outside enum")
        expected = rule.get("type")
        if expected:
            allowed = expected if isinstance(expected, list) else [expected]
            checks = {"object": lambda x: isinstance(x, dict), "array": lambda x: isinstance(x, list),
                      "string": lambda x: isinstance(x, str), "null": lambda x: x is None,
                      "boolean": lambda x: isinstance(x, bool),
                      "number": lambda x: isinstance(x, (int, float)) and not isinstance(x, bool),
                      "integer": lambda x: isinstance(x, int) and not isinstance(x, bool)}
            if not any(checks[t](value) for t in allowed):
                errors.append(f"{path}: expected type {allowed}")
                return
        if isinstance(value, str) and "pattern" in rule and not re.search(rule["pattern"], value):
            errors.append(f"{path}: pattern mismatch")
        if isinstance(value, list):
            if len(value) < rule.get("minItems", 0):
                errors.append(f"{path}: too few items")
            if isinstance(rule.get("items"), dict):
                for index, item in enumerate(value):
                    walk(item, rule["items"], f"{path}[{index}]")
        if isinstance(value, dict):
            for key in rule.get("required", []):
                if key not in value:
                    errors.append(f"{path}: missing required property {key}")
            properties = rule.get("properties", {})
            for key, item in value.items():
                if key in properties:
                    walk(item, properties[key], f"{path}.{key}")
                elif rule.get("additionalProperties") is False:
                    errors.append(f"{path}: unexpected property {key}")

    walk(instance, schema, "$")
    return errors
