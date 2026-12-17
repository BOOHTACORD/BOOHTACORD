"""A native recovery PASS must describe the requested fault and actual invariants."""
from unittest import TestCase
from .native_plan import outage_roles, validate_scenario


class NativePlanTest(TestCase):
    def scenario(self, kind):
        roles = outage_roles(kind)
        return dict(status='PASS', outage_roles=list(roles), observed_outage_seconds=120,
                    stable_pair_seconds=10, original_channel=True,
                    new_lease='sfu' in roles, same_room='sfu' not in roles,
                    listener_preserved=True, deafen_preserved=True,
                    mute_after_undeafen=True, no_late_rejoin_after_leave=True,
                    microphone_capture=False, human_audibility='NOT_RUN')

    def test_api_sfu_and_preserved_default_have_distinct_verified_contracts(self):
        for kind, roles in [('api', ('api',)), ('sfu', ('sfu',)), ('both', ('api', 'sfu'))]:
            with self.subTest(kind=kind):
                self.assertEqual(outage_roles(kind), roles)
                validate_scenario(self.scenario(kind), roles)
        for unknown in ['production', '', 'api,sfu', None]:
            with self.subTest(unknown=unknown), self.assertRaises(ValueError):
                outage_roles(unknown)

    def test_success_for_a_different_outage_never_satisfies_requested_case(self):
        with self.assertRaises(ValueError):
            validate_scenario(self.scenario('both'), outage_roles('api'))

    def test_api_outage_must_preserve_room_lease_and_original_channel(self):
        for key, value in [('same_room', False), ('new_lease', True), ('original_channel', False)]:
            result = self.scenario('api'); result[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_scenario(result, outage_roles('api'))

    def test_sfu_outage_requires_fresh_room_lease_and_stable_recovery(self):
        for key, value in [('same_room', True), ('new_lease', False), ('stable_pair_seconds', 9)]:
            result = self.scenario('sfu'); result[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_scenario(result, outage_roles('sfu'))

    def test_no_pass_for_missing_or_short_fault_or_unproved_cancel_and_listener(self):
        for key, value in [('status', 'FAIL'), ('observed_outage_seconds', 119),
                           ('observed_outage_seconds', True), ('listener_preserved', False),
                           ('deafen_preserved', False), ('mute_after_undeafen', False),
                           ('no_late_rejoin_after_leave', False), ('microphone_capture', True),
                           ('human_audibility', 'PASS')]:
            result = self.scenario('both'); result[key] = value
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                validate_scenario(result, outage_roles('both'))
        result = self.scenario('both'); del result['outage_roles']
        with self.assertRaises(ValueError):
            validate_scenario(result, outage_roles('both'))
