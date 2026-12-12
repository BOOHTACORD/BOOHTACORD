import unittest

from tools.load.screen_share_matrix.l10_runtime.receipt import validate_activity


def complete_activity():
    return {phase: {'rounds': rounds, 'textMessages': rounds, 'dmMessages': rounds}
            for phase, rounds in (('steady', 3), ('soak', 9))}


class L10ActivityReceiptTest(unittest.TestCase):
    def test_requires_matching_message_counts_in_each_active_phase(self):
        self.assertTrue(validate_activity(complete_activity()))
        missing = complete_activity()
        del missing['steady']
        self.assertFalse(validate_activity(missing))
        mismatch = complete_activity()
        mismatch['soak']['dmMessages'] -= 1
        self.assertFalse(validate_activity(mismatch))

    def test_rejects_lone_sample_and_nonnumeric_counts(self):
        for value in (1, True, '3'):
            with self.subTest(value=value):
                activity = complete_activity()
                activity['steady'] = dict.fromkeys(('rounds', 'textMessages', 'dmMessages'), value)
                self.assertFalse(validate_activity(activity))
