"""Native tests for the pure #878 registry advisory on synthetic fixtures."""
import copy
import unittest

from tools.ci.actual_acceptance.plan import select as acceptance
from tools.ci.select_changes.registry_shadow import REGISTRY
from tools.ci.select_changes.registry_targets import registry_targets
from tools.ci.select_changes.selection import classify

E1 = 'clients/web/src/realtime/e1.ts'
E2 = 'clients/web/src/realtime/e2.ts'
V1 = 'clients/web/src/voice/v1.ts'
CATALOG = {'features': [
    {'id': 'connection.recovery', 'components': ['cmp.web.realtime'], 'parity_ids': ['realtime.recovery']},
    {'id': 'voice.long', 'components': ['cmp.web.voice'], 'parity_ids': ['voice.long_recovery']}],
    'components': [{'id': 'cmp.web.realtime', 'paths': [E1, E2]}, {'id': 'cmp.web.voice', 'paths': [V1]}]}

def _entry(old=E1, new=E2, added=(), removed=()):
    return {'oldEntrypoint': old, 'newEntrypoint': new, 'addedTests': list(added), 'removedTests': list(removed)}

def _row(sid, group='connection_status', web=None):
    return {'group': group, 'id': sid, 'platforms': {'web': web or _entry()}}

def _cmp(mode, scenarios):
    return {'mode': mode, 'reason': mode, 'scenarios': scenarios}

def _report(changed, comparisons, **extra):
    phases = {name: _cmp('unchanged', []) for name in ('base_to_head', 'head_to_index', 'index_to_working', 'base_to_working')}
    phases.update(comparisons)
    report = {'source': 'working', 'base': 'a' * 40, 'merge_base': 'a' * 40, 'head': 'b' * 40,
              'fingerprint': 'f' * 64, 'changed_paths': changed, 'applicable': True, 'comparisons': phases,
              'legacy_gates': ['backend', 'contracts', 'flutter', 'web'], 'legacy_uncertain': False,
              'actual_acceptance': acceptance(['docs/notes.md']), 'conservative': False, 'reason': None}
    report.update(extra)
    return report

class RegistryTargetTests(unittest.TestCase):
    def test_two_mapped_web_rows_in_an_existing_source_narrow(self):
        rows = [_row('realtime.recovery'),
                _row('voice.long_recovery', 'voice', _entry(V1, V1, added=['clients/web/src/voice/extra.spec.ts']))]
        comparisons = {'base_to_working': _cmp('scope', rows)}
        report = _report([REGISTRY, 'docs/notes.md'], comparisons)
        before = copy.deepcopy(report)
        out = registry_targets(report, CATALOG)
        self.assertEqual(before, report)
        paths = sorted(['docs/notes.md', E1, E2, V1, 'clients/web/src/voice/extra.spec.ts'])
        self.assertEqual(('scope', paths, ['clients/web/src/voice/extra.spec.ts'], []),
                         (out['mode'], out['candidate_paths'], out['added_tests'], out['removed_tests']))
        self.assertEqual((['connection.recovery', 'voice.long'], ['base_to_working', 'base_to_working']),
                         ([s['feature'] for s in out['scenarios']], [s['comparison'] for s in out['scenarios']]))
        self.assertEqual((classify(paths)['gates'], acceptance(paths)), (out['proposed_gates'], out['proposed_acceptance']))

    def test_unmapped_endpoint_is_conservative(self):
        rows = [_row('realtime.recovery', web=_entry('clients/web/src/ghost/gone.ts'))]
        out = registry_targets(_report([REGISTRY], {'base_to_working': _cmp('scope', rows)}), CATALOG)
        self.assertEqual(('conservative', ['backend', 'contracts', 'flutter', 'web']),
                         (out['mode'], out['proposed_gates']))
        self.assertIn('maps to', out['reason'])

    def test_ambiguous_feature_binding_is_conservative(self):
        catalog = {'features': CATALOG['features'] + [{'id': 'dup.owner', 'components': ['cmp.web.realtime'],
                                                       'parity_ids': ['realtime.recovery']}],
                   'components': CATALOG['components']}
        comparisons = {'base_to_working': _cmp('scope', [_row('realtime.recovery')])}
        out = registry_targets(_report([REGISTRY], comparisons), catalog)
        self.assertIn('2 feature owners', out['reason'])
        comparisons = {'base_to_working': _cmp('scope', [_row('no.such.row')])}
        out = registry_targets(_report([REGISTRY], comparisons), CATALOG)
        self.assertIn('0 feature owners', out['reason'])

    def test_unknown_ambient_and_policy_changes_block_narrowing(self):
        comparisons = {'base_to_working': _cmp('scope', [_row('realtime.recovery')])}
        for changed in ([REGISTRY, 'unexpected/runtime.conf'], [REGISTRY, 'clients/web/src/ghost/new.ts'],
                        [REGISTRY, 'tools/ci/select_changes/selection.py']):
            with self.subTest(changed=changed[-1]):
                out = registry_targets(_report(changed, comparisons), CATALOG)
                self.assertEqual('conservative', out['mode'])

    def test_mixed_existing_paths_are_retained_without_the_registry(self):
        changed = [REGISTRY, 'docs/notes.md', E2, E1, E1]
        comparisons = {'base_to_working': _cmp('scope', [_row('realtime.recovery')])}
        out = registry_targets(_report(changed, comparisons), CATALOG)
        retained = ['clients/web/src/realtime/e1.ts', 'clients/web/src/realtime/e2.ts', 'docs/notes.md']
        self.assertEqual(('scope', retained), (out['mode'], out['candidate_paths']))
        self.assertEqual(acceptance(retained), out['proposed_acceptance'])

    def test_cancelled_staged_change_stays_visible_as_evidence(self):
        staged = _entry(E1, E1, added=['clients/web/src/realtime/staged.spec.ts'])
        reverted = _entry(E1, E1, removed=['clients/web/src/realtime/staged.spec.ts'])
        comparisons = {'base_to_head': _cmp('unchanged', []),
                       'head_to_index': _cmp('scope', [_row('realtime.recovery', web=staged)]),
                       'index_to_working': _cmp('scope', [_row('realtime.recovery', web=reverted)]),
                       'base_to_working': _cmp('unchanged', [])}
        out = registry_targets(_report([REGISTRY], comparisons), CATALOG)
        self.assertEqual(('scope', 2), (out['mode'], len(out['scenarios'])))
        self.assertEqual((['clients/web/src/realtime/staged.spec.ts'], ['clients/web/src/realtime/staged.spec.ts']),
                         (out['added_tests'], out['removed_tests']))

    def test_distinct_added_and_removed_paths_are_exposed_separately(self):
        entry = _entry(E1, E2, added=['clients/web/src/realtime/added.spec.ts'],
                       removed=['clients/web/src/realtime/removed.spec.ts'])
        comparisons = {'base_to_working': _cmp('scope', [_row('realtime.recovery', web=entry)])}
        out = registry_targets(_report([REGISTRY], comparisons), CATALOG)
        self.assertEqual((['clients/web/src/realtime/added.spec.ts'], ['clients/web/src/realtime/removed.spec.ts']),
                         (out['added_tests'], out['removed_tests']))
        web = out['scenarios'][0]['platforms']['web']
        self.assertEqual((E1, E2), (web['oldEntrypoint'], web['newEntrypoint']))

    def test_malformed_or_drifting_reports_keep_the_authoritative_scope(self):
        drifted = _report([REGISTRY], {}, conservative=True, reason='source drift during the observation')
        out = registry_targets(drifted, CATALOG)
        self.assertEqual(('conservative', 'source drift during the observation',
                          ['backend', 'contracts', 'flutter', 'web'], []),
                         (out['mode'], out['reason'], out['proposed_gates'], out['candidate_paths']))
        for broken in (None, {}, dict(_report([REGISTRY], {}), conservative='yes')):
            with self.subTest(broken=type(broken).__name__):
                self.assertEqual('conservative', registry_targets(broken, CATALOG)['mode'])
