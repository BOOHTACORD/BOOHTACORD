"""Focused native tests for the scenario-context CLI wiring (issue #875)."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from tools.ci.preflight.inventory import git
from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.context.projection import project_scenario_context

ROOT = Path(__file__).resolve().parents[3]
PILOT = 'auth.session'
KNOWN_PATH = 'clients/web/src/workspace/WorkspaceApp.vue'
UNKNOWN_PATH = 'backend/internal/scenario_context_probe/unknown.go'
ENTRY = [sys.executable, '-m', 'tools.product_map', 'scenario-context']


def _run(*arguments):
    return subprocess.run([*ENTRY, *arguments], cwd=ROOT, capture_output=True, text=True)


class ScenarioContextCliTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = json.loads((ROOT / 'tools/qa/local_features/features.json').read_text(encoding='utf-8'))
        cls.sources = (registry, load_curated_catalog(ROOT, registry))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def test_feature_projection_known_pilot(self):
        registry, curated = self.sources
        result = project_scenario_context(ROOT, registry, curated, feature=PILOT)
        self.assertEqual(result['coverage'], 'INCOMPLETE')
        self.assertEqual(result['mode'], 'feature')
        feature = result['features'][0]
        self.assertEqual(feature['id'], PILOT)
        self.assertTrue({'web', 'ios', 'android'} <= set(feature['entrypoints']))
        self.assertTrue(feature['tests'] and feature['native_targets'])
        self.assertTrue({'id', 'status', 'runtime'} <= set(feature['verification'][0]))
        self.assertTrue(result['source_state']['head'] and result['source_state']['fingerprint'])
        self.assertIn('START_AGENT.md', result['references'])
        self.assertTrue(result['gaps'])

    def test_projection_input_errors(self):
        registry, curated = self.sources
        with self.assertRaisesRegex(ValueError, 'unknown feature'):
            project_scenario_context(ROOT, registry, curated, feature='no.such_feature')
        with self.assertRaisesRegex(ValueError, '--base'):
            project_scenario_context(ROOT, registry, curated, paths=['backend/internal/x/y.go'])

    def test_projection_json_is_deterministic(self):
        registry, curated = self.sources
        first = project_scenario_context(ROOT, registry, curated, feature=PILOT)
        second = project_scenario_context(ROOT, registry, curated, feature=PILOT)
        self.assertEqual(json.dumps(first, sort_keys=True), json.dumps(second, sort_keys=True))

    def test_cli_renders_both_formats(self):
        process = _run('--feature', PILOT, '--format', 'json')
        self.assertEqual(process.returncode, 0, process.stderr)
        result = json.loads(process.stdout)
        self.assertEqual(result['coverage'], 'INCOMPLETE')
        self.assertEqual(result['features'][0]['id'], PILOT)
        markdown = _run('--feature', PILOT, '--format', 'markdown')
        self.assertEqual(markdown.returncode, 0, markdown.stderr)
        self.assertIn('# Scenario context (INCOMPLETE)', markdown.stdout)
        self.assertIn(PILOT, markdown.stdout)
        self.assertIn('START_AGENT.md', markdown.stdout)

    def test_cli_accepts_exact_and_unknown_paths(self):
        base = git(ROOT, 'rev-parse', 'HEAD').decode('ascii').strip()
        process = _run('--path', KNOWN_PATH, '--path', UNKNOWN_PATH, '--base', base, '--format', 'json')
        self.assertEqual(process.returncode, 0, process.stderr)
        result = json.loads(process.stdout)
        self.assertEqual(result['mode'], 'path')
        self.assertEqual(result['requested_paths'], sorted([KNOWN_PATH, UNKNOWN_PATH]))
        self.assertIn(PILOT, result['impact']['direct_features'])
        self.assertIn(UNKNOWN_PATH, result['impact']['unclassified_runtime_paths'])

    def test_cli_rejects_bad_inputs_with_nonzero_exit(self):
        process = _run('--feature', 'no.such_feature')
        self.assertNotEqual(process.returncode, 0)
        self.assertIn('unknown feature', process.stderr)
        process = _run('--path', 'backend/internal/x/y.go')
        self.assertNotEqual(process.returncode, 0)
        self.assertIn('--base', process.stderr)
        process = _run('--feature', PILOT, '--base', '0' * 40)
        self.assertNotEqual(process.returncode, 0)
        self.assertIn('Unable to read the requested Git source state', process.stderr)

    def test_clean_checkout_keeps_requested_feature_in_verification_scope(self):
        registry, curated = self.sources
        checkout = self.root
        git(checkout, 'init', '-q')
        git(checkout, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
            '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'base')
        result = project_scenario_context(checkout, registry, curated, feature=PILOT)
        self.assertEqual(result['observed_paths'], [])
        self.assertIn(KNOWN_PATH, result['verification_paths'])
        self.assertIn('web', result['gates']['gates'])
        self.assertTrue(any(path.startswith('clients/web/') for path in result['applicable_tests']))


if __name__ == '__main__':
    unittest.main()
