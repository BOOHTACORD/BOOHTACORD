"""The actual producer must satisfy the unchanged fail-closed required gate."""
import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from tools.ci.actual_acceptance.plan import select as acceptance
from tools.ci.required_gate.validation import validate
from .run import main
from .selection import ALL,classify,dependency_map


class ProducerTests(unittest.TestCase):
    def produce(self,paths):
        with tempfile.TemporaryDirectory() as temporary:
            event=Path(temporary)/'event.json';output=Path(temporary)/'outputs'
            event.write_text('{}')
            with patch.dict(os.environ,{'GITHUB_EVENT_PATH':str(event),
                    'GITHUB_EVENT_NAME':'pull_request','GITHUB_OUTPUT':str(output)}), \
                    patch('tools.ci.select_changes.run.changed_paths',return_value=paths), \
                    contextlib.redirect_stdout(io.StringIO()):
                main()
            return dict(line.split('=',1) for line in output.read_text().splitlines())

    def test_component_uncertainty_expands_even_when_actual_map_knows_the_leaf(self):
        for path in ('tools/qa/dependency_outage/media.py','tools/qa/ws_session/roster.py'):
            with self.subTest(path=path):
                self.assertTrue(classify([path])['uncertain'])
                self.assertEqual(acceptance([path])['profiles'],['ws-session'])
                output=self.produce([path]);fallback=acceptance(None)
                self.assertEqual(json.loads(output['actual_profiles']),fallback['profiles'])
                self.assertEqual(json.loads(output['actual_release_required']),fallback['release_required'])
                self.assertEqual(json.loads(output['actual_physical_required']),fallback['physical_required'])
                self.assertTrue(all(output[gate]=='true' for gate in ALL))
                jobs={role:role for role in ('changes','contracts','backend','web','flutter','windows','actual')}
                needs={name:{'result':'success'} for name in jobs.values()}
                needs['changes']['outputs']=output
                validate(needs,jobs,dependency_map()[1])

    def test_known_component_keeps_its_reviewed_actual_profile_selection(self):
        paths=['tools/qa/client_lifecycle/run.py']
        self.assertFalse(classify(paths)['uncertain'])
        output=self.produce(paths)
        self.assertEqual(json.loads(output['actual_profiles']),acceptance(paths)['profiles'])
        self.assertEqual(output['uncertain'],'false')

    def test_policy_change_produces_full_fallback_matrix(self):
        for paths in (['tools/ci/select_changes/selection.py'],
                      ['docs/operations.md','clients/web/app.ts','tools/ci/actual_acceptance/plan-v1.json']):
            with self.subTest(paths=paths):
                self.assertTrue(classify(paths)['uncertain'])
                output=self.produce(paths);fallback=acceptance(None)
                self.assertEqual(json.loads(output['actual_profiles']),fallback['profiles'])
                self.assertEqual(json.loads(output['actual_release_required']),fallback['release_required'])
                self.assertEqual(json.loads(output['actual_physical_required']),fallback['physical_required'])
                self.assertTrue(all(output[gate]=='true' for gate in ALL))
                self.assertEqual(output['uncertain'],'true')
                jobs={role:role for role in ('changes','contracts','backend','web','flutter','windows','actual')}
                needs={name:{'result':'success'} for name in jobs.values()}
                needs['changes']['outputs']=output
                validate(needs,jobs,dependency_map()[1])
