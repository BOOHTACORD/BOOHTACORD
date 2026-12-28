"""Only the owned L10 preview worker gets the requested CPU allowance."""
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from tools.load.screen_share_matrix.l10_runtime import stack


class WorkerBudgetTest(unittest.TestCase):
    def test_limit_is_positive_and_cannot_exceed_engine(self):
        for value in (0, -1, True, 2.5):
            with self.assertRaises(ValueError):
                stack.Stack(Path('.'), Path('.'), egress_cpus=value)
        with patch.object(stack, 'docker', return_value='4'):
            lab = stack.Stack(Path('.'), Path('.'), egress_cpus=6)
            with self.assertRaises(ValueError):
                lab.verify_budget()

    def test_quota_only_changes_egress_and_preserves_owned_mounts(self):
        for cpus in (2, 6):
            args = {} if cpus == 2 else {'egress_cpus': cpus}
            lab = stack.Stack(Path('.'), Path('.'), **args)
            with patch.object(stack, 'docker', return_value='12'), patch.object(stack, 'run') as run:
                lab.verify_budget()
                lab.container('egress', 'pinned', '-v', 'fixture:/screen-previews', memory='2g')
                command = run.call_args.args
                self.assertEqual([x for x in command if x.startswith('--cpus=')], [f'--cpus={cpus}'])
                self.assertIn('--memory=2g', command)
                self.assertIn('fixture:/screen-previews', command)
                self.assertIn(stack.LABEL+'='+lab.owner, command)
                self.assertIn(('container', lab.owner+'-egress'), lab.resources)
            with patch.object(stack.PortableStack, 'container') as other:
                lab.container('sfu', 'pinned')
                other.assert_called_once_with('sfu', 'pinned')

    def test_observed_limits_cannot_be_substituted(self):
        lab = stack.Stack(Path('.'), Path('.'), egress_cpus=6)
        name = lab.owner+'-egress'
        info = dict(Id='owned', State={'Running': True}, Config={'Labels': {stack.LABEL: lab.owner}},
                    Image='pinned', HostConfig={'NanoCpus': 2000000000, 'Memory': 2147483648})
        with patch.object(stack, 'docker', side_effect=[name, json.dumps([info])]):
            with self.assertRaisesRegex(ValueError, 'quota'):
                lab.owned_services()
