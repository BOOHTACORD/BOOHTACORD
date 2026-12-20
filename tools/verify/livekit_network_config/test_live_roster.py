import unittest

from .fixtures import valid_model
from .model import validate


class LiveRosterConfigTests(unittest.TestCase):
    def test_stored_participant_roster_cannot_authorize_revocation_absence(self):
        for config in ({}, {"enable_psrpc_for_get_list_participants": False}):
            with self.subTest(config=config):
                livekit, *other = valid_model()
                livekit["api"] = config
                with self.assertRaisesRegex(ValueError, "live participant roster"):
                    validate(livekit, *other)
