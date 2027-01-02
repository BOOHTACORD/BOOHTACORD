"""An observation phase cannot substitute for the switch command outcome."""
import json
import unittest

from tools.release.install.diagnostics import failure_response, validate_response
from .phases import LIMITS, Phases, PhaseFailed
from .receipt import build
from .test_receipt import CONTROLLER, SHA, outcomes
from .transfer import install_response


class VoiceCommandTests(unittest.TestCase):
    def test_only_consistent_command_outcomes_survive(self):
        for phase, status in (('before', 'not_started'), ('during', 'unknown'),
                              ('during', 'completed'), ('after', 'completed')):
            name = 'voice_' + phase + '_switch_missing'
            value = failure_response(name, 2, status)
            raw = json.dumps(value).encode()
            phases = Phases(SHA, CONTROLLER)
            for step in tuple(LIMITS)[:4]:
                phases.run_operation(step, lambda _: None)
            with self.assertRaises(PhaseFailed):
                phases.run_operation('remote_install', lambda _: raw, validator=install_response)
            actual = phases.failure()
            row = build(outcomes(), actual)['delivery']['phases'][-1]
            self.assertEqual(row['switch_status'], status)
            self.assertEqual(row['affected_sessions'], 2)
            for invalid in [True, 'private', None, 'not_started' if phase != 'before' else 'completed']:
                with self.assertRaises(ValueError):
                    validate_response(json.dumps(dict(value, switch_status=invalid)))
                actual['phases'][-1]['switch_status'] = invalid
                self.assertNotIn('delivery', build(outcomes(), actual))
