"""Validate the direct-message history corpus against the exact OpenAPI schema.

The Go producer test (backend/internal/chat/list_direct_message_history/api) proves
the handler's real HTTP response equals the shared corpus payload. This module proves
each corpus payload conforms to the exact OpenAPI 3.1.1 schema of the
listDirectMessageHistory operation: the validation root is the operation's exact
``200 application/json`` response schema with the document's ``components.schemas``
attached at the same root, so ``Draft202012Validator`` resolves local ``$ref``
pointers natively and a sibling of ``$ref`` applies exactly as JSON Schema 2020-12
defines. All schema-language semantics (type, required, format, integer bounds,
additionalProperties) stay with ``jsonschema`` so a nonexistent calendar date such
as 2026-02-30 is rejected by the ``date-time`` format check rather than a
hand-written pattern.
"""
import copy
import json
import unittest

from jsonschema import Draft202012Validator, FormatChecker

from .source import ROOT

OPENAPI_PATH = ROOT / "contracts" / "openapi.yaml"
CORPUS_PATH = ROOT / "contracts" / "direct-message-history.fixtures.json"
ROUTE = "/api/v1/direct-messages/{directMessageID}/messages"
CALENDAR_CASE = "created-at-nonexistent-calendar-date"
NULL_BODY_CASE = "null-body"
FRACTIONAL_REVISION_CASE = "fractional-revision"
MINIMAL_PAGE_CASE = "valid-minimal-live-page"
FULL_PAGE_CASE = "valid-full-live-page"


class DirectMessageHistoryCorpusTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.document = json.loads(OPENAPI_PATH.read_text(encoding="utf-8-sig"))
        cls.corpus = json.loads(CORPUS_PATH.read_text(encoding="utf-8-sig"))
        operation = cls.document["paths"][ROUTE]["get"]
        success = operation["responses"]["200"]["content"]["application/json"]["schema"]
        # Draft 2020-12 resolves "#/components/schemas/..." against the schema root,
        # so attaching components here lets the validator dereference the operation's
        # own $ref natively, with legal $ref siblings still applying.
        cls.schema = {**success, "components": {"schemas": cls.document["components"]["schemas"]}}
        cls.validator = Draft202012Validator(cls.schema, format_checker=FormatChecker())

    def _case(self, name):
        case = next((item for item in self.corpus["cases"] if item["name"] == name), None)
        self.assertIsNotNone(case, f"corpus is missing the {name} control")
        return case

    def test_corpus_schema_labels_agree_with_exact_openapi(self):
        self.assertTrue(self.corpus["cases"], "corpus has no cases")
        for case in self.corpus["cases"]:
            with self.subTest(case=case["name"]):
                valid = self.validator.is_valid(case["payload"])
                self.assertEqual(
                    valid,
                    case["schema"] == "valid",
                    f"{case['name']}: labeled {case['schema']!r} but the exact OpenAPI "
                    f"schema says {'valid' if valid else 'invalid'}",
                )

    def test_nonexistent_calendar_date_is_rejected_by_date_time_format(self):
        case = self._case(CALENDAR_CASE)
        self.assertEqual(case["schema"], "invalid")
        categories = {error.validator for error in self.validator.iter_errors(case["payload"])}
        self.assertFalse(self.validator.is_valid(case["payload"]))
        self.assertIn("format", categories)

    def test_sibling_required_on_ref_applies_alongside_the_resolved_schema(self):
        baseline = self._case(MINIMAL_PAGE_CASE)
        self.assertEqual(baseline["schema"], "valid")
        self.assertTrue(self.validator.is_valid(baseline["payload"]))
        tightened = copy.deepcopy(self.schema)
        items = (
            tightened["components"]["schemas"]["DirectMessageMessagePage"]
            ["properties"]["messages"]["items"]
        )
        items["required"] = ["edited_at"]
        tightened_validator = Draft202012Validator(tightened, format_checker=FormatChecker())
        self.assertFalse(
            tightened_validator.is_valid(baseline["payload"]),
            "a legal sibling of $ref must apply: the minimal page carries no edited_at",
        )
        self.assertTrue(tightened_validator.is_valid(self._case(FULL_PAGE_CASE)["payload"]))

    def test_explicit_null_for_required_field_is_rejected(self):
        case = self._case(NULL_BODY_CASE)
        self.assertEqual(case["schema"], "invalid")
        categories = {error.validator for error in self.validator.iter_errors(case["payload"])}
        self.assertFalse(self.validator.is_valid(case["payload"]))
        self.assertIn("type", categories)

    def test_fractional_revision_is_rejected_as_non_integer(self):
        case = self._case(FRACTIONAL_REVISION_CASE)
        self.assertEqual(case["schema"], "invalid")
        categories = {error.validator for error in self.validator.iter_errors(case["payload"])}
        self.assertFalse(self.validator.is_valid(case["payload"]))
        self.assertIn("type", categories)


if __name__ == "__main__":
    unittest.main()
