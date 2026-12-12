"""Scenario-reference validation over the real registry, catalog and temporary roots."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.catalog.scenario_references import validate_scenario_references

ROOT = Path(__file__).resolve().parents[3]
FEATURE_ID = 'auth.session'

BAD_REFERENCES = [
    ('requirement_ids', 'REQ-AUTH-99'),
    ('decision_paths', 'docs/adr/ADR-015-long-lived-voice-roster-sse.md'),
    ('evidence_paths', 'evidence/qa/nonexistent-875-fixture.md'),
    ('contract_paths', '../contracts/openapi.yaml'),
]


class ScenarioReferencesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = json.loads((ROOT / 'tools/qa/local_features/features.json')
                              .read_text(encoding='utf-8'))
        curated = load_curated_catalog(ROOT, registry)
        session = next(item for item in curated['features'] if item['id'] == FEATURE_ID)
        cls.session_feature = copy.deepcopy(session)

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def test_invalid_scenario_reference_is_rejected(self):
        for field, value in BAD_REFERENCES:
            with self.subTest(field=field, value=value):
                feature = copy.deepcopy(self.session_feature)
                feature['scenario_context'][field] = [value]
                with self.assertRaisesRegex(ValueError, field) as error:
                    validate_scenario_references(ROOT, [feature])
                self.assertIn(FEATURE_ID, str(error.exception))

    def test_malformed_requirement_ids_are_rejected(self):
        for requirement_ids in (None, [], [['REQ-AUTH-02']]):
            with self.subTest(requirement_ids=requirement_ids):
                feature = copy.deepcopy(self.session_feature)
                if requirement_ids is None:
                    del feature['scenario_context']['requirement_ids']
                else:
                    feature['scenario_context']['requirement_ids'] = requirement_ids
                with self.assertRaisesRegex(ValueError, 'auth.session: .*requirement_ids'):
                    validate_scenario_references(ROOT, [feature])

    def test_valid_scenario_context_passes(self):
        validate_scenario_references(ROOT, [self.session_feature])

    def test_catalog_without_scenario_context_needs_no_manifests(self):
        validate_scenario_references(self.root, [{'id': 'voice.test', 'components': []}])

    def test_historical_evidence_is_a_reference_not_a_gate(self):
        (self.root / 'backlog').mkdir()
        (self.root / 'backlog/approved-requirements.json').write_text(
            json.dumps({'requirement_ids': ['REQ-AUTH-01']}), encoding='utf-8')
        (self.root / 'docs/requirements').mkdir(parents=True)
        (self.root / 'docs/requirements/manifest.json').write_text(json.dumps({
            'active_decisions': ['docs/adr/ADR-002-opaque-session-tokens.md'],
            'decisions': [{'path': 'docs/adr/ADR-002-opaque-session-tokens.md',
                           'status': 'accepted'}],
        }), encoding='utf-8')
        for relative in ('docs/adr/ADR-002-opaque-session-tokens.md',
                         'contracts/session.yaml', 'evidence/qa/session-875.md'):
            target = self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('NOT_RUN historical record', encoding='utf-8')
        feature = {'id': FEATURE_ID, 'scenario_context': {
            'requirement_ids': ['REQ-AUTH-01'],
            'decision_paths': ['docs/adr/ADR-002-opaque-session-tokens.md'],
            'contract_paths': ['contracts/session.yaml'],
            'evidence_paths': ['evidence/qa/session-875.md'],
        }}
        validate_scenario_references(self.root, [feature])


if __name__ == '__main__':
    unittest.main()
