"""Focused native tests for the pure voice-deployment topology planner (#665)."""

import dataclasses
import unittest

from tools.load.voice_deployment.plan import (ACTORS_PER_ROOM, DIAGNOSTIC_ACCEPTANCE_MARKER, DIAGNOSTIC_PROFILE,
                  FULL_ACCEPTANCE_MARKER, FULL_PROFILE, PlanError, RECONNECT_ROOM_ORDINAL,
                  ROOM_COUNT, SINGLE_DEPLOYMENT_SCOPE, TOTAL_ACTORS, build_plan)


def accounts(count):
    return tuple(dict(ID=f"acct-raw-{i:03d}", Login=f"login-secret-{i:03d}",
                      Password=f"password-secret-{i:03d}") for i in range(count))


def rooms(count=ROOM_COUNT):
    return tuple(f"room-raw-{index}" for index in range(count))


def build(count=TOTAL_ACTORS, profile=FULL_PROFILE):
    return build_plan(accounts(count), rooms(), profile=profile)


class TopologyTests(unittest.TestCase):
    def test_five_room_graph_partitioned_by_fixture_order(self):
        built = build()
        self.assertEqual([room.room_ordinal for room in built.rooms], [1, 2, 3, 4, 5])
        self.assertEqual(built.actor_ordinals, tuple(range(1, TOTAL_ACTORS + 1)))
        for index, room in enumerate(built.rooms):
            self.assertEqual(room.actor_ordinals,
                             tuple(range(index * ACTORS_PER_ROOM + 1, (index + 1) * ACTORS_PER_ROOM + 1)))

    def test_totals_five_senders_and_ninety_five_listeners(self):
        built = build()
        senders = [room.sender_ordinal for room in built.rooms]
        listeners = [ordinal for room in built.rooms for ordinal in room.listener_ordinals]
        self.assertEqual(senders, list(range(1, TOTAL_ACTORS, ACTORS_PER_ROOM)))
        self.assertEqual(len(listeners), TOTAL_ACTORS - ROOM_COUNT)
        self.assertEqual(len(set(listeners) | set(senders)), TOTAL_ACTORS)

    def test_reconnect_viewer_is_distinct_designated_listener_in_one_room(self):
        built = build()
        self.assertEqual(built.reconnect_room_ordinal, RECONNECT_ROOM_ORDINAL)
        reconnect_room = built.rooms[RECONNECT_ROOM_ORDINAL - 1]
        viewer = built.reconnect_viewer_ordinal
        self.assertIn(viewer, reconnect_room.listener_ordinals)
        self.assertNotIn(viewer, (reconnect_room.sender_ordinal, *built.dm_subjects[0]))

    def test_evidence_subjects_are_coherent_within_rooms(self):
        built = build()
        self.assertEqual(len(built.text_subjects), ROOM_COUNT)
        self.assertEqual(len(built.dm_subjects), ROOM_COUNT)
        for room_ordinal, sender, listener in built.dm_subjects:
            self.assertIn(sender, built.rooms[room_ordinal - 1].actor_ordinals)
            self.assertIn(listener, built.rooms[room_ordinal - 1].actor_ordinals)
            self.assertNotEqual(sender, listener)

    def test_duplicate_ids_rejected(self):
        duplicated = accounts(TOTAL_ACTORS)[:-1] + (accounts(1)[0],)
        with self.assertRaisesRegex(PlanError, "duplicate account"):
            build_plan(duplicated, rooms())
        with self.assertRaisesRegex(PlanError, "duplicate room"):
            build_plan(accounts(TOTAL_ACTORS), rooms()[:4] + (rooms()[0],))

    def test_count_mismatches_rejected(self):
        with self.assertRaisesRegex(PlanError, "exactly 100"):
            build_plan(accounts(99), rooms())
        with self.assertRaises(PlanError):
            build_plan(accounts(TOTAL_ACTORS), rooms(4))
        with self.assertRaises(PlanError):
            build_plan(accounts(97), rooms(), profile=DIAGNOSTIC_PROFILE)
        with self.assertRaises(PlanError):
            build_plan(accounts(5), rooms(), profile=DIAGNOSTIC_PROFILE)

    def test_malformed_inputs_rejected(self):
        for bad in (None, "accounts", object(), {"0": accounts(1)[0]}):
            with self.assertRaises(PlanError):
                build_plan(bad, rooms())
        for bad_room in (None, "", 3.5):
            with self.assertRaises(PlanError):
                build_plan(accounts(TOTAL_ACTORS), rooms()[:4] + (bad_room,))
        with self.assertRaisesRegex(PlanError, "malformed account"):
            build_plan([object()] * TOTAL_ACTORS, rooms())
        with self.assertRaisesRegex(PlanError, "unknown"):
            build_plan(accounts(TOTAL_ACTORS), rooms(), profile="shadow")
        for bad_dependency in ([(1,)], ["ab"]):
            with self.assertRaisesRegex(PlanError, "malformed dependency"):
                build_plan(accounts(TOTAL_ACTORS), rooms(), dependencies=bad_dependency)

    def test_cross_room_dependencies_rejected(self):
        with self.assertRaisesRegex(PlanError, "cross-room"):
            build_plan(accounts(TOTAL_ACTORS), rooms(), dependencies=[(1, 2), (1, 21)])
        with self.assertRaisesRegex(PlanError, "unadmitted"):
            build_plan(accounts(TOTAL_ACTORS), rooms(), dependencies=[(1, 999)])

    def test_explicit_diagnostic_scope_cannot_reach_full_marker(self):
        short = build(10, profile=DIAGNOSTIC_PROFILE)
        full = build()
        self.assertEqual(short.profile, DIAGNOSTIC_PROFILE)
        self.assertEqual(short.acceptance_marker, DIAGNOSTIC_ACCEPTANCE_MARKER)
        self.assertNotEqual(short.acceptance_marker, FULL_ACCEPTANCE_MARKER)
        self.assertNotEqual(short.acceptance_marker, full.acceptance_marker)
        self.assertEqual((len(short.actor_ordinals), len(short.rooms)), (10, ROOM_COUNT))
        sized = build(TOTAL_ACTORS, profile=DIAGNOSTIC_PROFILE)
        self.assertEqual(sized.acceptance_marker, DIAGNOSTIC_ACCEPTANCE_MARKER)

    def test_result_retains_no_access_data_and_is_immutable(self):
        built = build()
        blob = repr(dataclasses.asdict(built)) + repr(built)
        for secret in ("acct-raw", "login-secret", "password-secret", "room-raw", "http"):
            self.assertNotIn(secret, blob)
        self.assertEqual(built.deployment_scope, SINGLE_DEPLOYMENT_SCOPE)
        with self.assertRaises(dataclasses.FrozenInstanceError):
            built.profile = "mutated"


if __name__ == "__main__":
    unittest.main()
