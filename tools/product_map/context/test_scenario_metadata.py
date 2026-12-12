"""Focused native tests for curated scenario-context projection (issue #875).

They reuse the real registry and catalog and a temporary Git repository, so the
projection is exercised without exposing current worktree changes. Everything
here stays read-only: no catalog, registry or generated output is modified.
"""
import json
import tempfile
import unittest
from pathlib import Path

from tools.ci.preflight.inventory import git
from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.context.cli import _markdown
from tools.product_map.context.projection import project_scenario_context

ROOT = Path(__file__).resolve().parents[3]
ROUTES = (('auth.session', 'clients/web/src/workspace/logout_flow.ts'),
          ('voice.long_recovery', 'clients/web/src/voice/room_admission/establish.ts'),
          ('realtime.recovery', 'clients/web/src/realtime/realtime_event_delivery.ts'))
UNKNOWN = 'backend/internal/scenario_context_probe/unknown.go'


def _clean_base(root):
    git(root, 'init', '-q')
    git(root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'base')
    return git(root, 'rev-parse', 'HEAD').decode('ascii').strip()


class ScenarioMetadataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = json.loads((ROOT / 'tools/qa/local_features/features.json').read_text(encoding='utf-8'))
        cls.sources = (registry, load_curated_catalog(ROOT, registry))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def test_scenario_context_matches_curated_record_in_both_modes(self):
        registry, curated = self.sources
        records = {item['id']: item for item in curated['features']}
        base = _clean_base(self.root)
        for feature_id, path in ROUTES:
            with self.subTest(feature_id=feature_id):
                expected = records[feature_id].get('scenario_context')
                self.assertTrue(expected, f'{feature_id} lacks curated scenario_context')
                by_feature = project_scenario_context(self.root, registry, curated, feature=feature_id)
                self.assertEqual(by_feature['features'][0]['scenario_context'], expected)
                self.assertEqual(by_feature['mode'], 'feature')
                by_path = project_scenario_context(self.root, registry, curated, paths=[path], base=base)
                rows = {row['id']: row for row in by_path['features']}
                self.assertIn(feature_id, rows, f'{path} must project {feature_id}')
                self.assertEqual(rows[feature_id]['scenario_context'], expected)
                self.assertEqual(sorted(rows), by_path['impact']['direct_features'])
                self.assertEqual(by_path['mode'], 'path')
                self.assertEqual(by_path['observed_paths'], [])

    def test_markdown_renders_refs_state_flow_and_historical_evidence(self):
        registry, curated = self.sources
        base = _clean_base(self.root)
        result = project_scenario_context(self.root, registry, curated,
                                          paths=[path for _, path in ROUTES], base=base)
        markdown = _markdown(result)
        records = {item['id']: item for item in curated['features']}
        self.assertIn('# Scenario context (INCOMPLETE)', markdown)
        for feature_id, _ in ROUTES:
            with self.subTest(feature_id=feature_id):
                context = records[feature_id].get('scenario_context')
                self.assertTrue(context, f'{feature_id} lacks curated scenario_context')
                self.assertIn(f'## Feature {feature_id}:', markdown)
                for identifier in context['requirement_ids']:
                    self.assertIn(identifier, markdown)
                positions = [markdown.index(step) for step in context['state_flow']]
                self.assertEqual(positions, sorted(positions))
                for key in ('decision_paths', 'contract_paths', 'evidence_paths'):
                    for reference in context[key]:
                        self.assertIn(f'[{reference}]({reference})', markdown)
        self.assertIn('Historical evidence', markdown)
        self.assertIn('not current gate results', markdown)

    def test_unknown_path_remains_incomplete_without_feature_facts(self):
        registry, curated = self.sources
        base = _clean_base(self.root)
        result = project_scenario_context(self.root, registry, curated, paths=[UNKNOWN], base=base)
        self.assertEqual(result['coverage'], 'INCOMPLETE')
        self.assertEqual(result['features'], [])
        self.assertEqual(result['impact']['unclassified_runtime_paths'], [UNKNOWN])
        self.assertIn(UNKNOWN, result['gaps'][0])
        markdown = _markdown(result)
        self.assertNotIn('## Feature', markdown)
        self.assertIn('# Scenario context (INCOMPLETE)', markdown)
        self.assertIn(UNKNOWN, markdown)


if __name__ == '__main__':
    unittest.main()
