"""A new video track after RTC loss must produce its own complete screen view."""
import unittest

from . import test_screen_graph
from .screen_checks import RECONNECT, VIEW
from .screen_graph import validate

RESTORED = 'screen.view.recovered'


class RecoveredView(unittest.TestCase):
    def setUp(self):
        fixture = test_screen_graph.ScreenGraph()
        fixture.setUp()
        self.docs, self.receipt = fixture.docs, fixture.receipt
        self.viewer = self.receipt['terminals'][1]
        self.receipt['recovered'] = dict(frames=3)
        fixture.make_trace(1, RECONNECT)
        original = self.viewer[VIEW]
        fixture.make_trace(1, VIEW)
        self.viewer[RESTORED], self.viewer[VIEW] = self.viewer[VIEW], original
        self.spans(VIEW)[0]['endTimeUnixNano'] = '100'
        self.spans(RECONNECT)[0]['startTimeUnixNano'] = '200'
        self.spans(RESTORED)[0].update(startTimeUnixNano='250', endTimeUnixNano='300')

    def spans(self, name):
        return self.docs[self.viewer[name]['trace']]['batches'][0]['scopeSpans'][0]['spans']

    def verify(self):
        validate(self.receipt, self.docs.__getitem__)

    def test_both_first_frames(self):
        self.verify()

    def test_missing_second_view(self):
        del self.viewer[RESTORED]
        with self.assertRaisesRegex(ValueError, 'missing-recovered-view'):
            self.verify()

    def test_cannot_replay_original_view(self):
        self.viewer[RESTORED] = self.viewer[VIEW]
        with self.assertRaisesRegex(ValueError, 'reused-trace'):
            self.verify()

    def test_rejects_two_views_before_disconnect(self):
        self.spans(RESTORED)[0]['endTimeUnixNano'] = '150'
        with self.assertRaisesRegex(ValueError, 'view-order'):
            self.verify()

    def test_rejects_transposed_views(self):
        self.viewer[RESTORED], self.viewer[VIEW] = self.viewer[VIEW], self.viewer[RESTORED]
        with self.assertRaisesRegex(ValueError, 'view-order'):
            self.verify()

    def test_cannot_change_lease(self):
        for span in self.spans(RESTORED):
            span['attributes'][3]['value']['stringValue'] = 'different-lease'
        with self.assertRaisesRegex(ValueError, 'foreign-media-session'):
            self.verify()

    def test_requires_decoded_frame(self):
        self.spans(RESTORED).pop(2)
        with self.assertRaisesRegex(ValueError, 'missing-stage'):
            self.verify()

    def test_receipt_must_declare_recovery(self):
        del self.receipt['recovered']
        with self.assertRaisesRegex(ValueError, 'unexpected-recovery'):
            self.verify()

    def test_view_already_in_progress_at_reconnect(self):
        self.spans(RESTORED)[0]['startTimeUnixNano'] = '150'
        with self.assertRaisesRegex(ValueError, 'view-order'):
            self.verify()
