# QWEN_REGISTRY_SHADOW_ANCHOR
"""Native tests for the read-only registry shadow diagnostic (#878), on real temporary Git."""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from tools.ci.select_changes import registry_shadow
from tools.ci.select_changes.registry_shadow import observe

REG = registry_shadow.REGISTRY

def _git(root, *args):
    return subprocess.run(['git', *args], cwd=root, check=True, capture_output=True).stdout

def _web(groups):
    return groups['connection_status']['parity'][0]['platforms']['web']

def _doc(mutate=None):
    def row(sid):
        return {'id': sid, 'platforms': {name: {'entrypoint': f'clients/{name}/e.ts',
                                                'tests': [f'clients/{name}/t1.spec.ts']} for name in ('web', 'ios', 'android')}}
    groups = {'connection_status': {'paths': ['clients/**'], 'parity': [row('realtime.recovery')]},
              'voice': {'paths': ['clients/**'], 'parity': [row('voice.long_recovery')]}}
    if mutate:
        mutate(groups)
    return json.dumps(groups, sort_keys=True).encode('utf-8')

class ShadowTests(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='registry_shadow_')
        for args in (('init', '-q'), ('config', 'user.email', 's@i'), ('config', 'user.name', 's'), ('config', 'commit.gpgsign', 'false')):
            _git(self.root, *args)
        self._commit(**{REG: _doc()})
        self.base = _git(self.root, 'rev-parse', 'HEAD').decode('ascii').strip()

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def _commit(self, **files):
        for name, content in files.items():
            (Path(self.root) / name).parent.mkdir(parents=True, exist_ok=True)
            (Path(self.root) / name).write_bytes(content.encode('utf-8') if isinstance(content, str) else content)
        _git(self.root, 'add', '-A')
        _git(self.root, 'commit', '-qm', 'fixture')

    def _write(self, name, content):
        (Path(self.root) / name).write_bytes(content.encode('utf-8') if isinstance(content, str) else content)

    def test_committed_addition_is_scope_with_legacy_gates(self):
        def mutate(groups):
            _web(groups)['tests'].append('clients/web/voice_extra.spec.ts')
            groups['voice']['parity'][0]['platforms']['android']['tests'].append('clients/android/vx_test.dart')
        self._commit(**{REG: _doc(mutate)})
        for source in ('head', 'working'):
            report = observe(self.root, self.base, source)
            rows = [(r['group'], r['id'], list(r['platforms'])) for r in report['comparisons']['base_to_head']['scenarios']]
            self.assertEqual([('connection_status', 'realtime.recovery', ['web']), ('voice', 'voice.long_recovery', ['android'])], rows)
            self.assertEqual(['backend', 'contracts', 'flutter', 'web'], report['legacy_gates'])

    def test_index_only_edit_cancellation_stays_visible(self):
        self._write(REG, _doc(lambda g: _web(g)['tests'].append('clients/web/staged.spec.ts')))
        _git(self.root, 'add', '--', REG)
        self._write(REG, _doc())
        report = observe(self.root, self.base)
        self.assertEqual({'base_to_head': 'unchanged', 'head_to_index': 'scope',
                          'index_to_working': 'scope', 'base_to_working': 'unchanged'},
                         {key: report['comparisons'][key]['mode'] for key in report['comparisons']})

    def test_working_copy_entrypoint_change_is_reported(self):
        self._write(REG, _doc(lambda g: _web(g).update(entrypoint='clients/web/e2.ts', tests=['clients/web/t1.spec.ts', 'clients/web/w.spec.ts'])))
        report = observe(self.root, self.base)
        self.assertEqual({'base_to_head': 'unchanged', 'head_to_index': 'unchanged',
                          'index_to_working': 'scope', 'base_to_working': 'scope'},
                         {key: report['comparisons'][key]['mode'] for key in report['comparisons']})
        self.assertEqual('clients/web/e2.ts', report['comparisons']['index_to_working']['scenarios'][0]['platforms']['web']['newEntrypoint'])

    def test_fingerprints_are_distinct_and_stable(self):
        first = observe(self.root, self.base, 'head')['fingerprint']
        self._commit(**{REG: _doc(lambda g: _web(g)['tests'].append('clients/web/committed.spec.ts'))})
        second = observe(self.root, self.base, 'head')['fingerprint']
        self._write(REG, _doc(lambda g: _web(g)['tests'].append('clients/web/dirty.spec.ts')))
        third = observe(self.root, self.base, 'head')['fingerprint']
        working = {observe(self.root, self.base)['fingerprint'] for _ in range(2)}
        self.assertEqual((third, len(working), first != second, working.pop() in (first, second, third)), (second, 1, True, False))

    def test_docs_only_scope_is_not_applicable(self):
        self._commit(**{'docs/notes.md': '# notes\n'})
        for source in ('head', 'working'):
            report = observe(self.root, self.base, source)
            self.assertFalse(report['applicable'])
            self.assertFalse(report['conservative'], report['reason'])
            self.assertEqual(['contracts'], report['legacy_gates'])
            self.assertIn('outside the selected scope', report['reason'])

    def test_conservative_policy_and_malformed_inputs(self):
        self._commit(**{REG: b'{"broken": ', 'tools/ci/select_changes/selection.py': '# policy\n'})
        report = observe(self.root, self.base)
        self.assertIn('protected policy change', report['reason'])
        self.assertEqual(sorted(registry_shadow.ALL), report['legacy_gates'])
        self.assertEqual(5, len(report['actual_acceptance']['profiles']))
        self.assertEqual('conservative', report['comparisons']['base_to_head']['mode'])
        Path(self.root, REG).unlink()
        report = observe(self.root, self.base)
        self.assertEqual('conservative', report['comparisons']['index_to_working']['mode'])

    def test_source_drift_is_detected_in_head_mode(self):
        real_git = registry_shadow.git
        def drift(root, *args):
            if args == ('rev-parse', 'HEAD'):
                drift.calls = getattr(drift, 'calls', 0) + 1
                if drift.calls > 1:
                    return b'0' * 40 + b'\n'
            return real_git(root, *args)
        registry_shadow.git = drift
        self.addCleanup(setattr, registry_shadow, 'git', real_git)
        report = observe(self.root, self.base, 'head')
        self.assertIn('source drift', report['reason'])
