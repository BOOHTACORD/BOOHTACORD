import json
import unittest

from tools.ci.select_changes.registry_diff import registry_diff

READINESS = "clients/web/src/realtime/connection_lifecycle/readiness.spec.ts"
CORPUS = "clients/web/src/voice/attempt_owner/corpus.spec.ts"

def _plat(entrypoint, tests):
    return {"entrypoint": entrypoint, "tests": list(tests)}

def _row(sid, web_tests=("clients/web/t.spec.ts",)):
    return {"id": sid, "expected": "stable", "platforms": {
        "web": _plat("clients/web/e.ts", web_tests),
        "ios": _plat("clients/ios/e.ts", ["clients/ios/t_test.dart"]),
        "android": _plat("clients/android/e.ts", ["clients/android/t_test.dart"])}}

def _group(rows):
    return {"paths": ["clients/**"], "parity_review": {"issue": 518}, "parity": rows}

def _base_groups():
    return {"connection_status": _group([_row("realtime.recovery", ("t1.spec.ts", "ready.spec.ts")),
                                         _row("keep.me")]),
            "voice": _group([_row("voice.long_recovery")])}

def _doc(groups):
    return json.dumps(groups).encode("utf-8")

def _first_web(groups):
    return groups["connection_status"]["parity"][0]["platforms"]

class _Guarded(unittest.TestCase):
    def assert_conservative(self, before, after):
        result = registry_diff(before, after)
        self.assertEqual(("conservative", []), (result["mode"], result["scenarios"]), result["reason"])

class ScopeModeTests(_Guarded):
    def test_two_changed_web_rows_only(self):
        before = _doc(_base_groups())
        groups = _base_groups()
        _first_web(groups)["web"]["tests"].append(READINESS)
        groups["voice"]["parity"][0]["platforms"]["web"]["tests"].append(CORPUS)
        result = registry_diff(before, _doc(groups))
        self.assertEqual("scope", result["mode"], result["reason"])
        json.dumps(result)
        seen = [(row["group"], row["id"], row["platforms"]["web"]["addedTests"]) for row in result["scenarios"]]
        self.assertEqual([("connection_status", "realtime.recovery", [READINESS]), ("voice", "voice.long_recovery", [CORPUS])], seen)
        for row in result["scenarios"]:
            plat = row["platforms"]["web"]
            self.assertEqual(({"group", "id", "platforms"}, ["web"], {"oldEntrypoint", "newEntrypoint", "addedTests", "removedTests"}),
                             (set(row), sorted(row["platforms"]), set(plat)))
            self.assertEqual((plat["oldEntrypoint"], plat["removedTests"]), (plat["newEntrypoint"], []))
    def test_identical_reordered_and_reformatted_are_unchanged(self):
        groups = _base_groups()
        before = _doc(groups)
        self.assertEqual("unchanged", registry_diff(before, before)["mode"])
        _first_web(groups)["web"]["tests"].reverse()
        groups["connection_status"]["parity"].reverse()
        reordered = _doc({"voice": groups["voice"], "connection_status": groups["connection_status"]})
        for after in (reordered, json.dumps(groups, indent=2).encode("utf-8")):
            result = registry_diff(before, after)
            self.assertEqual(("unchanged", []), (result["mode"], result["scenarios"]), result["reason"])
    def test_two_platforms_aggregate_into_one_row_both_directions(self):
        groups = _base_groups()
        plats = _first_web(groups)
        plats["web"]["tests"].append(READINESS)
        plats["ios"]["entrypoint"] = "clients/ios/rt_v2.dart"
        before, after = _doc(_base_groups()), _doc(groups)
        result = registry_diff(before, after)
        self.assertEqual(("scope", 1), (result["mode"], len(result["scenarios"])), result["reason"])
        row = result["scenarios"][0]
        self.assertEqual(("connection_status", "realtime.recovery", ["web", "ios"]), (row["group"], row["id"], list(row["platforms"])))
        self.assertEqual([READINESS], row["platforms"]["web"]["addedTests"])
        self.assertEqual(("clients/ios/e.ts", "clients/ios/rt_v2.dart"), (row["platforms"]["ios"]["oldEntrypoint"], row["platforms"]["ios"]["newEntrypoint"]))
        swapped = registry_diff(after, before)["scenarios"][0]["platforms"]
        self.assertEqual(([], [READINESS], "clients/ios/rt_v2.dart", "clients/ios/e.ts"), (swapped["web"]["addedTests"], swapped["web"]["removedTests"], swapped["ios"]["oldEntrypoint"], swapped["ios"]["newEntrypoint"]))

class ConservativeModeTests(_Guarded):
    def test_ambiguous_changes_are_conservative(self):
        before = _doc(_base_groups())
        mutators = [
            lambda g: g["connection_status"]["parity"][0].update(expected="changed"),
            lambda g: g["connection_status"]["parity"][0]["platforms"]["web"].update(timeout=30),
            lambda g: g["connection_status"].update(parity_review={"issue": 519}),
            lambda g: g.update(brand_new=_group([_row("brand.new")])),
            lambda g: g["voice"]["parity"].append(_row("voice.extra")),
            lambda g: g["connection_status"]["parity"].pop(1),
        ]
        for mutate in mutators:
            groups = _base_groups()
            mutate(groups)
            self.assert_conservative(before, _doc(groups))
    def test_wrapper_and_invalid_documents_reject_early(self):
        good, rows = _doc(_base_groups()), _base_groups()["connection_status"]["parity"]
        for raw in (b"", b"{}", b"not json", b'{"a": 1, "a": 2}',
                    json.dumps({"groups": [{"name": "web", "parity": rows}]}).encode("utf-8"),
                    json.dumps({"groups": {"connection_status": _group(rows)}}).encode("utf-8")):
            self.assert_conservative(raw, good)
            self.assert_conservative(good, raw)
        self.assert_conservative(b"{}", b"{}")
        self.assert_conservative(b'{"voice":{"parity":[]}}', b'{"voice":{"parity":[]}}')
        groups = _base_groups()
        groups["voice"]["parity"].append(_row("realtime.recovery"))
        self.assert_conservative(good, _doc(groups))
    def test_malformed_platform_structure_is_conservative(self):
        good = _doc(_base_groups())
        for bad in ({"entrypoint": "a.ts", "tests": []},
                    {"entrypoint": "a.ts", "tests": "a.spec.ts"},
                    {"entrypoint": "a.ts", "tests": ["a", "a"]},
                    {"entrypoint": "", "tests": ["a.spec.ts"]},
                    {"entrypoint": "../a.ts", "tests": ["a.spec.ts"]},
                    {"entrypoint": "a.ts", "tests": ["../a.spec.ts"]},
                    {"entrypoint": 7, "tests": ["a.spec.ts"]}):
            groups = _base_groups()
            _first_web(groups)["web"] = bad
            self.assert_conservative(good, _doc(groups))
        groups = _base_groups()
        _first_web(groups).pop("android")
        _first_web(groups)["windows"] = _plat("w.ts", ["w.spec.ts"])
        self.assert_conservative(good, _doc(groups))
