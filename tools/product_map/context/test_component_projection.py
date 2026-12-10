"""Regression coverage for pilot ownership rendered from the real catalog."""
import json
import tempfile
import unittest
from pathlib import Path

from tools.ci.preflight.inventory import git
from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.context.cli import _markdown
from tools.product_map.context.projection import project_scenario_context

ROOT = Path(__file__).resolve().parents[3]
REALTIME = 'realtime.recovery'
DELIVERY = 'clients/web/src/realtime/realtime_event_delivery.ts'
OWNER_ROWS = (
    ('auth.session', 'cmp.web.workspace_logout',
     'clients/web/src/workspace/logout_flow.ts', 'components'),
    ('voice.long_recovery', 'cmp.web.voice_recovery_state',
     'clients/web/src/voice/connection_state/recovery.ts', 'components'),
    (REALTIME, 'cmp.web.realtime_connection_lifecycle', DELIVERY, 'dependency_components'),
)


class ScenarioContextProjectionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = json.loads((ROOT / 'tools/qa/local_features/features.json').read_text(encoding='utf-8'))
        cls.sources = (registry, load_curated_catalog(ROOT, registry))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.checkout = Path(self.temporary.name)
        git(self.checkout, 'init', '-q')
        git(self.checkout, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
            '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'base')

    def test_owner_appears_with_its_runtime_path(self):
        for feature_id, component, runtime_path, group in OWNER_ROWS:
            with self.subTest(feature_id=feature_id, component=component,
                              runtime_path=runtime_path, group=group):
                output = project_scenario_context(self.checkout, *self.sources, feature=feature_id)
                row = next(item for item in output['features'][0][group] if item['id'] == component)
                self.assertIn(runtime_path, row['paths'])
                self.assertIn(runtime_path, output['verification_paths'])
                self.assertTrue(any(line.startswith(f'  - {component} (') and runtime_path in line
                                    for line in _markdown(output).splitlines()))
                self.assertEqual(output['coverage'], 'INCOMPLETE')

    def test_realtime_includes_indirect_provider_without_changing_path_mode(self):
        output = project_scenario_context(self.checkout, *self.sources, feature=REALTIME)
        providers = output['features'][0]['dependency_components']
        provider_ids = [item['id'] for item in providers]
        self.assertEqual(provider_ids, ['cmp.web.chat_social_hints', 'cmp.web.realtime_connection_lifecycle'])
        (hints,) = providers[0]['paths']
        self.assertIn(hints, output['verification_paths'])
        self.assertIn('contracts', output['gates']['gates'])

        base = output['source_state']['head']
        path_output = project_scenario_context(self.checkout, *self.sources, paths=[DELIVERY], base=base)
        self.assertEqual(path_output['verification_paths'], [DELIVERY])
        self.assertIn(REALTIME, path_output['impact']['direct_features'])


if __name__ == '__main__':
    unittest.main()
