import unittest
from fnmatch import fnmatchcase
from .selection import ALL, classify, select


class SelectionTests(unittest.TestCase):
    def test_gateway_is_verified_without_spurious_native_release(self):
        self.assertEqual(select(['support_gateway/policy.py','tests/support_gateway/test_policy.py']),{'contracts'})
    def test_docs_do_not_build_clients(self):
        self.assertEqual(select(['docs/operations.md', 'evidence/run.json']), {'contracts'})

    def test_backend_includes_release_gate(self):
        self.assertEqual(select(['backend/internal/config/runtime/load.go']), {'contracts', 'backend', 'server'})

    def test_shared_rnnoise_source_checks_web_and_native_consumers(self):
        self.assertEqual(select(['clients/flutter/packages/flutter_webrtc/common/rnnoise/upstream/src/rnn_data.c']),
                         {'contracts', 'web', 'flutter', 'windows', 'server'})

    def test_native_changes_require_flutter_and_windows(self):
        self.assertEqual(select(['clients/flutter/lib/src/app_state.dart']), {'contracts', 'flutter', 'windows'})

    def test_contract_changes_include_every_consumer(self):
        self.assertEqual(select(['contracts/api.yaml']), set(select(None)))

    def test_unknown_path_and_toolchain_drift_are_conservative(self):
        for paths in [None, ['unexpected/runtime.conf'], ['tools/toolchains.json'], ['.github/workflows/ci.yaml']]:
            self.assertEqual(select(paths), {'contracts', 'backend', 'web', 'flutter', 'windows', 'server'})

    def test_production_config_checks_server_not_native_build(self):
        self.assertEqual(select(['deploy/compose.yaml']), {'contracts', 'backend', 'web', 'server'})

    def test_unions_both_sides_of_a_move(self):
        self.assertEqual(select(['clients/web/a.ts', 'clients/flutter/a.dart']),
                         {'contracts', 'web', 'flutter', 'windows', 'server'})

    def test_empty_diff_still_checks_contracts(self):
        self.assertEqual(select([]), {'contracts'})

    def test_policy_paths_select_every_gate_and_flag_uncertainty(self):
        for path in ['tools/ci/select_changes/dependencies.json','tools/ci/actual_acceptance/plan-v1.json',
                     'tools/ci/select_changes/selection.py','tools/ci/select_changes/run.py',
                     'tools/ci/actual_acceptance/plan.py']:
            with self.subTest(path=path):
                self.assertTrue(classify([path])['uncertain'])
                self.assertEqual(select([path]),set(ALL))

    def test_mixed_policy_and_known_paths_stay_conservative(self):
        self.assertEqual(select(['docs/operations.md','clients/web/app.ts',
                                 'tools/ci/actual_acceptance/plan-v1.json']),set(ALL))

class ExplainTests(unittest.TestCase):
    def _check(self, paths):
        default = classify(paths)
        result = classify(paths, explain=True)
        self.assertEqual(set(default), {'gates', 'server_release_impact', 'native_release_impact',
                                        'map_version', 'map_sha256', 'uncertain'})
        self.assertEqual({k: v for k, v in result.items() if k != 'explanation'}, default)
        explanation = result['explanation']
        self.assertEqual(set(explanation), set(ALL))
        for gate, entry in explanation.items():
            self.assertEqual(entry['selected'], gate in default['gates'])
            records = entry['sources']
            self.assertEqual(records, sorted(records, key=lambda r: (r['path'], r['pattern'])))
            self.assertEqual(len(records), len({(r['path'], r['pattern']) for r in records}))
            for record in records:
                self.assertEqual(set(record), {'path', 'pattern', 'map_sha256'})
                if record['pattern'] is not None:
                    self.assertTrue(fnmatchcase(record['path'], record['pattern']))
                self.assertEqual(record['map_sha256'], default['map_sha256'])
            if default['uncertain']:
                self.assertTrue(entry['reason'].startswith('conservative: '))
            else:
                expected = 'no matching rule' if not entry['selected'] else (
                    'baseline-required' if gate == 'contracts' else 'matching dependency rule')
                self.assertEqual(entry['reason'], expected)
        return explanation
    def test_web_path_explains_selected_and_omitted_gates(self):
        explanation = self._check(['clients/web/a.ts'])
        self.assertEqual(explanation['contracts']['reason'], 'baseline-required')
        self.assertEqual(explanation['web']['reason'], 'matching dependency rule')
        self.assertEqual(explanation['server']['reason'], 'matching dependency rule')
        self.assertEqual(explanation['backend']['reason'], 'no matching rule')
        for gate in ('contracts', 'web', 'server'):
            self.assertEqual([r['path'] for r in explanation[gate]['sources']], ['clients/web/a.ts'])
        self.assertEqual(explanation['backend']['sources'], [])
    def test_docs_example_keeps_only_contracts_baseline(self):
        explanation = self._check(['docs/operations.md'])
        self.assertEqual(explanation['contracts']['reason'], 'baseline-required')
        self.assertEqual([r['path'] for r in explanation['contracts']['sources']], ['docs/operations.md'])
        for gate in ('backend', 'web', 'flutter', 'windows', 'server'):
            self.assertEqual(explanation[gate], {'selected': False, 'reason': 'no matching rule', 'sources': []})
    def test_protected_path_gets_conservative_selector_reason(self):
        explanation = self._check(['tools/ci/select_changes/selection.py'])
        for gate in ALL:
            self.assertTrue(explanation[gate]['selected'])
            self.assertEqual(explanation[gate]['reason'], 'conservative: selector policy changed')
            self.assertEqual([r['path'] for r in explanation[gate]['sources']], ['tools/ci/select_changes/selection.py'])
    def test_invalid_and_unmapped_paths_get_conservative_reason(self):
        for paths in (['unexpected/runtime.conf'], ['/abs/runtime.conf'], ['../escape.conf'], [{}], [[]]):
            explanation = self._check(paths)
            for gate in ALL:
                self.assertEqual(explanation[gate]['reason'], 'conservative: invalid or unmapped path')
                self.assertEqual([r['path'] for r in explanation[gate]['sources']], paths if isinstance(paths[0], str) else [])
    def test_missing_input_is_conservative_for_every_gate(self):
        explanation = self._check(None)
        for gate in ALL:
            self.assertEqual(explanation[gate], {'selected': True, 'reason': 'conservative: input absent',
                                                 'sources': []})
    def test_empty_diff_keeps_contracts_baseline(self):
        explanation = self._check([])
        self.assertEqual(explanation['contracts'], {'selected': True, 'reason': 'baseline-required', 'sources': []})
        for gate in ('backend', 'web', 'flutter', 'windows', 'server'):
            self.assertEqual(explanation[gate], {'selected': False, 'reason': 'no matching rule', 'sources': []})
    def test_sources_are_sorted_and_deduplicated(self):
        explanation = self._check(['clients/web/a.ts', 'clients/flutter/a.dart', 'clients/web/a.ts'])
        self.assertEqual([r['path'] for r in explanation['contracts']['sources']],
                         ['clients/flutter/a.dart', 'clients/web/a.ts'])
        self.assertEqual([r['path'] for r in explanation['web']['sources']], ['clients/web/a.ts'])
        self.assertEqual([r['path'] for r in explanation['server']['sources']], ['clients/web/a.ts'])
