"""Contract tests for the L10 two-hour soak schedule."""

import json
import unittest

from tools.load.screen_share_matrix import planner
from tools.load.screen_share_matrix.l10_schedule import FAULT_MAX_EVENTS, build_l10_schedule


def default_plan():
    return planner.plan_profile(planner.load_catalog(), 'L10')


def set_edges(plan, edges):
    plan['rooms'][0]['subscriptions'] = list(edges)
    plan['subscriptions'] = list(edges)


def replace_edge(plan, index, viewer, publisher):
    edges = list(plan['subscriptions'])
    edges[index] = (viewer, publisher)
    set_edges(plan, edges)


class L10ScheduleTest(unittest.TestCase):
    def reject_mutations(self, mutations):
        for label, mutate in mutations:
            with self.subTest(case=label):
                plan = default_plan()
                mutate(plan)
                with self.assertRaises(ValueError):
                    build_l10_schedule(plan)

    def test_default_catalog_and_json_roundtrip(self):
        plan = default_plan()
        schedule = build_l10_schedule(plan)
        self.assertEqual((schedule.profile_id, schedule.room_count), ('L10', 1))
        self.assertEqual((schedule.participants, schedule.publishers, schedule.repeats), (20, 10, 1))
        self.assertEqual(schedule.subscriptions, tuple(plan['rooms'][0]['subscriptions']))
        self.assertEqual(schedule, build_l10_schedule(json.loads(json.dumps(plan))))

    def test_exact_phases_and_fault_offsets(self):
        schedule = build_l10_schedule(default_plan())
        phases = schedule.phases
        self.assertEqual((phases.warmup_seconds, phases.ramp_seconds, phases.steady_min_seconds,
                          phases.cooldown_seconds, phases.soak_seconds), (30, 60, 600, 30, 7200))
        self.assertEqual([(event.kind, event.offset_seconds, event.max_events) for event in schedule.faults],
                         [('single-reconnect', 1800, FAULT_MAX_EVENTS),
                          ('preview-endpoint-unavailable', 3600, FAULT_MAX_EVENTS)])
        self.assertTrue(all(0 < event.offset_seconds < phases.soak_seconds for event in schedule.faults))

    def test_deterministic_fault_actors(self):
        plan = default_plan()
        room = plan['rooms'][0]
        actors = build_l10_schedule(plan).actors
        expected = [member for member in room['members'] if member not in room['publishers']]
        self.assertEqual((actors.reconnect_target, actors.control_actor), tuple(expected[:2]))
        self.assertEqual(actors.reconnect_publisher, dict(room['subscriptions'])[actors.reconnect_target])

    def test_bad_faults(self):
        def faults(plan):
            return plan['profile']['faults']

        self.reject_mutations((
            ('extra', lambda p: faults(p).append(dict(faults(p)[0]))),
            ('duplicate', lambda p: faults(p).__setitem__(1, dict(faults(p)[0]))),
            ('reordered', lambda p: faults(p).reverse()),
            ('offset', lambda p: faults(p)[0].update(at_seconds=900)),
            ('limit', lambda p: faults(p)[1].update(max_events=2)),
            ('boolean limit', lambda p: faults(p)[1].update(max_events=True)),
            ('kind', lambda p: faults(p)[1].update(kind='full-outage')),
        ))

    def test_bad_subscriptions(self):
        self.reject_mutations((
            ('self', lambda p: replace_edge(p, 0, p['subscriptions'][0][0], p['subscriptions'][0][0])),
            ('unknown source', lambda p: replace_edge(p, 0, p['subscriptions'][0][0], 'ghost')),
            ('foreign viewer', lambda p: replace_edge(p, 0, 'ghost', p['subscriptions'][0][1])),
            ('duplicate', lambda p: set_edges(p, p['subscriptions'] + p['subscriptions'][:1])),
            ('missing', lambda p: set_edges(p, p['subscriptions'][:-1])),
            ('flat mismatch', lambda p: p['subscriptions'].reverse()),
            ('unbalanced', lambda p: replace_edge(p, 10, p['subscriptions'][10][0], p['rooms'][0]['publishers'][1])),
        ))

    def test_bad_actor_ids_and_profile(self):
        def duplicate_publisher(plan):
            publishers = plan['rooms'][0]['publishers']
            removed, replacement = publishers[0], publishers[2]
            publishers[0] = replacement
            set_edges(plan, ((viewer, replacement if source == removed else source)
                             for viewer, source in plan['subscriptions']))

        self.reject_mutations((
            ('duplicate actor', lambda p: p['rooms'][0]['members'].__setitem__(1, p['rooms'][0]['members'][0])),
            ('unhashable actor', lambda p: p['rooms'][0]['members'].__setitem__(0, [])),
            ('foreign publisher', lambda p: p['rooms'][0]['publishers'].__setitem__(-1, 'ghost')),
            ('duplicate publisher', duplicate_publisher),
            ('profile room count mismatch', lambda p: p['profile']['rooms'][0].update(publishers=4)),
            ('repeats', lambda p: p.update(repeats=3)),
            ('impairment', lambda p: p['profile'].update(impairments=[{'target': 'downlink'}])),
            ('short soak', lambda p: p['phases_seconds'].update(soak=3600)),
            ('floating soak', lambda p: p['phases_seconds'].update(soak=7200.0)),
            ('profile ID', lambda p: p['profile'].update(id='L09')),
        ))
