"""Unit tests for the verified advisory explanations exposed by --explain."""
import io
import json
import sys
import unittest
from unittest.mock import patch

from tools.ci.select_changes import advisory_explanations, registry_advisory

LEGACY_PATHS = ['clients/web/a.ts']
CANDIDATE_PATHS = ['clients/flutter/lib/src/app_state.dart']
ALL_GATES = ['backend', 'contracts', 'flutter', 'server', 'web', 'windows']


def _ci(gates, digest='ci-digest'):
    return {'gates': sorted(gates), 'server_release_impact': False, 'native_release_impact': False,
            'map_version': 1, 'map_sha256': digest, 'uncertain': False,
            'explanation': {'explained': 'ci', 'gates': sorted(gates)}}


def _acceptance(digest):
    return {'profiles': ['lifecycle'], 'release_required': [], 'physical_required': [],
            'map_sha256': digest, 'map_version': 1, 'uncertain': False,
            'explanation': {'explained': 'acceptance', 'digest': digest}}


CI_WEB = _ci(['contracts', 'server', 'web'])
CI_FLUTTER = _ci(['contracts', 'flutter', 'windows'])
CI_WIDE = dict(_ci(ALL_GATES), uncertain=True)
ACC_WEB = _acceptance('acc-web')
ACC_FLUTTER = _acceptance('acc-flutter')
ACC_WIDE = _acceptance('acc-wide')
CI_BY_PATHS = {tuple(LEGACY_PATHS): CI_WEB, tuple(CANDIDATE_PATHS): CI_FLUTTER, None: CI_WIDE}
ACC_BY_PATHS = {tuple(LEGACY_PATHS): ACC_WEB, tuple(CANDIDATE_PATHS): ACC_FLUTTER, None: ACC_WIDE}

def _record(result):
    return {key: value for key, value in result.items() if key != 'explanation'}


class ExplanationsTests(unittest.TestCase):
    def _install(self):
        for name, mapping in (('classify', CI_BY_PATHS), ('plan_select', ACC_BY_PATHS)):
            patcher = patch.object(advisory_explanations, name,
                                   side_effect=lambda paths, *, explain=False, m=mapping:
                                   m[None if paths is None else tuple(paths)])
            patcher.start()
            self.addCleanup(patcher.stop)
    def _result(self, mode='scope'):
        return {'observation': {'legacy_uncertain': False, 'changed_paths': LEGACY_PATHS,
                                'legacy_gates': CI_WEB['gates'], 'actual_acceptance': _record(ACC_WEB)},
                'advice': {'mode': mode, 'candidate_paths': CANDIDATE_PATHS,
                           'proposed_gates': CI_FLUTTER['gates'], 'proposed_acceptance': _record(ACC_FLUTTER)},
                'runnable_added_tests': [], 'reason': None}
    def test_clean_scope_explains_different_legacy_and_proposed(self):
        self._install()
        out = advisory_explanations.explanations(self._result(), 'ci-digest')
        self.assertEqual(out['legacy']['ci'], CI_WEB['explanation'])
        self.assertEqual(out['legacy']['acceptance'], ACC_WEB['explanation'])
        self.assertEqual(out['proposed']['ci'], CI_FLUTTER['explanation'])
        self.assertEqual(out['proposed']['acceptance'], ACC_FLUTTER['explanation'])
        self.assertNotEqual(out['legacy']['ci'], out['proposed']['ci'])
    def test_conservative_advice_has_no_separate_proposal(self):
        self._install()
        out = advisory_explanations.explanations(self._result(mode='conservative'), 'ci-digest')
        self.assertIsNone(out['proposed'])
        self.assertEqual(out['legacy']['ci'], CI_WEB['explanation'])
        self.assertEqual(out['legacy']['acceptance'], ACC_WEB['explanation'])
    def test_uncertain_legacy_keeps_full_runtime_fallback(self):
        result = self._result()
        result['observation'].update(legacy_uncertain=True, legacy_gates=CI_WIDE['gates'],
                                     actual_acceptance=_record(ACC_WIDE))
        self._install()
        out = advisory_explanations.explanations(result, 'ci-digest')
        self.assertEqual(out['legacy']['ci'], CI_WIDE['explanation'])
        self.assertEqual(out['legacy']['acceptance'], ACC_WIDE['explanation'])
        self.assertEqual(out['proposed']['ci'], CI_FLUTTER['explanation'])
    def test_missing_acceptance_is_withheld(self):
        self._install()
        result = self._result()
        del result['observation']['actual_acceptance']
        del result['advice']['proposed_acceptance']
        out = advisory_explanations.explanations(result, 'ci-digest')
        self.assertIsNone(out['legacy']['acceptance'])
        self.assertIsNone(out['proposed']['acceptance'])
        self.assertEqual(out['legacy']['ci'], CI_WEB['explanation'])
        self.assertEqual(out['proposed']['ci'], CI_FLUTTER['explanation'])
    def test_acceptance_digest_mismatch_is_withheld(self):
        self._install()
        result = self._result()
        result['observation']['actual_acceptance'] = dict(_record(ACC_WEB), map_sha256='stale-digest')
        out = advisory_explanations.explanations(result, 'ci-digest')
        self.assertIsNone(out['legacy']['acceptance'])
        self.assertEqual(out['legacy']['ci'], CI_WEB['explanation'])
        self.assertEqual(out['proposed']['acceptance'], ACC_FLUTTER['explanation'])
    def test_cli_default_json_remains_identical_without_flag(self):
        payload = {'observation': {}, 'advice': {'mode': 'conservative'},
                   'runnable_added_tests': [], 'reason': None}
        with patch.object(registry_advisory, 'advisory', return_value=dict(payload)), \
                patch.object(sys, 'argv', ['registry_advisory', '--base', 'b' * 40]), \
                patch('sys.stdout', new_callable=io.StringIO) as buf:
            registry_advisory.main()
        self.assertEqual(json.loads(buf.getvalue()), payload)
    def test_cli_explain_flag_adds_only_explanations(self):
        payload = {'observation': {}, 'advice': {'mode': 'conservative'},
                   'runnable_added_tests': [], 'reason': None}
        marked = {'legacy': None, 'proposed': None}
        with patch.object(registry_advisory, 'advisory', return_value=dict(payload)), \
                patch.object(registry_advisory, 'explanations', return_value=marked), \
                patch.object(sys, 'argv', ['registry_advisory', '--base', 'b' * 40, '--explain']), \
                patch('sys.stdout', new_callable=io.StringIO) as buf:
            registry_advisory.main()
        out = json.loads(buf.getvalue())
        self.assertEqual(out.pop('explanations'), marked)
        self.assertEqual(out, payload)
