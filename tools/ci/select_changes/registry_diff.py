"""Pure scope observer for product-map registry documents (#878).

The top level maps group names to group objects; a group's ``parity`` list
holds scenario rows that carry exactly web/ios/android platform entries.
Malformed input fails closed to ``conservative``; rows are indexed by
(group, id) so document order, byte formatting and test order are inert.
"""
from __future__ import annotations

from typing import Any

from tools.ci.select_changes.selection import valid_path
from tools.product_map.serialization.strict_json import parse_record

PLATFORMS = ("web", "ios", "android")

def _result(mode: str, reason: str, scenarios: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"mode": mode, "reason": reason, "scenarios": scenarios or []}

def _path(value: Any) -> bool:
    return valid_path(value) and ':' not in value and value.isprintable()

def _drop(row: dict[str, Any], *keys: str) -> dict[str, Any]:
    return {k: v for k, v in row.items() if k not in keys}

def _check_platform(plat: Any, where: str) -> None:
    if not isinstance(plat, dict):
        raise ValueError(f"{where}: platform is not an object")
    if not _path(plat.get("entrypoint")):
        raise ValueError(f"{where}: bad entrypoint")
    tests = plat.get("tests")
    if not isinstance(tests, list) or not tests:
        raise ValueError(f"{where}: missing or empty tests")
    if any(not _path(t) for t in tests) or len(set(tests)) != len(tests):
        raise ValueError(f"{where}: bad or duplicate tests")

def _check_row(row: Any, group: str, label: str, seen: set[str]) -> None:
    if not isinstance(row, dict):
        raise ValueError(f"{label}: scenario is not an object")
    sid = row.get("id")
    if not isinstance(sid, str) or not sid:
        raise ValueError(f"{label}: scenario id missing or empty")
    if sid in seen:
        raise ValueError(f"{label}: duplicate scenario id {sid}")
    seen.add(sid)
    platforms = row.get("platforms")
    if not isinstance(platforms, dict) or set(platforms) != set(PLATFORMS):
        raise ValueError(f"{label}: platforms must be exactly web/ios/android for {sid}")
    for pname in PLATFORMS:
        _check_platform(platforms[pname], f"{label}/{group}/{sid}/{pname}")

def _index(record: Any, label: str) -> tuple[dict[tuple[str, str], dict[str, Any]], dict[str, Any]]:
    if not isinstance(record, dict) or not record:
        raise ValueError(f"{label}: empty or malformed document")
    rows: dict[tuple[str, str], dict[str, Any]] = {}
    metas: dict[str, Any] = {}
    seen: set[str] = set()
    for group_name, group in record.items():
        if not isinstance(group, dict):
            raise ValueError(f"{label}: group {group_name} is not an object")
        parity = group.get("parity")
        if not isinstance(parity, list) or not parity:
            raise ValueError(f"{label}: group {group_name} has no parity rows")
        metas[group_name] = {k: v for k, v in group.items() if k != "parity"}
        for row in parity:
            _check_row(row, group_name, label, seen)
            rows[(group_name, row["id"])] = row
    return rows, metas

def registry_diff(before: bytes, after: bytes) -> dict[str, Any]:
    """Classify the delta between two raw registry documents (#878)."""
    try:
        old_rows, old_meta = _index(parse_record(before), "before")
        new_rows, new_meta = _index(parse_record(after), "after")
    except (AttributeError, RecursionError, TypeError, ValueError) as exc:
        return _result("conservative", f"invalid registry document: {exc}")
    if set(old_meta) != set(new_meta):
        return _result("conservative", "group set changed")
    for name in sorted(old_meta):
        if old_meta[name] != new_meta[name]:
            return _result("conservative", f"group metadata changed for {name}")
    added = sorted(k for k in new_rows if k not in old_rows)
    removed = sorted(k for k in old_rows if k not in new_rows)
    if added or removed:
        return _result("conservative", f"scenario set changed added={added} removed={removed}")
    scope: list[dict[str, Any]] = []
    for key in sorted(old_rows):
        old_row, new_row = old_rows[key], new_rows[key]
        if _drop(old_row, "platforms") != _drop(new_row, "platforms"):
            return _result("conservative", f"scenario fields changed for {key[0]}/{key[1]}")
        deltas: dict[str, Any] = {}
        for pname in PLATFORMS:
            old_plat, new_plat = old_row["platforms"][pname], new_row["platforms"][pname]
            if _drop(old_plat, "entrypoint", "tests") != _drop(new_plat, "entrypoint", "tests"):
                return _result("conservative", f"platform fields changed for {key[0]}/{key[1]}/{pname}")
            old_tests, new_tests = set(old_plat["tests"]), set(new_plat["tests"])
            if old_plat["entrypoint"] != new_plat["entrypoint"] or old_tests != new_tests:
                deltas[pname] = {
                    "oldEntrypoint": old_plat["entrypoint"],
                    "newEntrypoint": new_plat["entrypoint"],
                    "addedTests": sorted(new_tests - old_tests),
                    "removedTests": sorted(old_tests - new_tests),
                }
        if deltas:
            scope.append({"group": key[0], "id": key[1], "platforms": deltas})
    if scope:
        return _result("scope", f"entrypoint/tests changed in {len(scope)} row(s)", scope)
    return _result("unchanged", "no registry changes detected")
