import copy
import unittest

from tools.load.screen_share_matrix import l09_schedule, planner
from tools.load.screen_share_matrix.l09_netem import (BANDWIDTH_KBPS, JITTER_MS, LOSS_PERCENT,
    RTT_MS, Impairment)


def l09_plan():
    return planner.plan_profile(planner.load_catalog(), 'L09')


def expected_settings():
    out = [Impairment('bandwidth', bandwidth_kbps=k) for k in BANDWIDTH_KBPS]
    out += [Impairment('loss', loss_percent=p) for p in LOSS_PERCENT]
    out += [Impairment('delay', rtt_ms=r, jitter_ms=j) for r, j in zip(RTT_MS, JITTER_MS)]
    return out


class L09ScheduleTest(unittest.TestCase):
    def test_valid_default_l09_is_immutable_and_complete(self):
        scenario = l09_schedule.load_l09_scenario()
        self.assertIsInstance(scenario, l09_schedule.Scenario)
        self.assertEqual((scenario.schema_version, scenario.profile_id, scenario.repeats,
                          scenario.baseline_seconds), (1, 'L09', 3, 60))
        self.assertEqual(len(scenario.domains), 20)
        self.assertEqual(len(scenario.trials), 12)
        self.assertEqual({domain for _, domain in scenario.domains},
                         {l09_schedule.PUBLISHING, l09_schedule.SELECTED_VIEWER,
                          l09_schedule.UNAFFECTED})
        with self.assertRaises(AttributeError):
            scenario.sender = 'R1-U02'

    def test_windows_account_for_exactly_600_seconds(self):
        scenario = l09_schedule.load_l09_scenario()
        self.assertEqual(scenario.trials[0].start_seconds, 60)
        self.assertEqual(scenario.trials[-1].recovery_end_seconds, 600)
        for earlier, later in zip(scenario.trials, scenario.trials[1:]):
            self.assertEqual(earlier.recovery_end_seconds, later.start_seconds)
        for window in scenario.trials:
            self.assertEqual(window.applied_end_seconds - window.start_seconds, 30)
            self.assertEqual(window.recovery_end_seconds - window.applied_end_seconds, 15)
        self.assertEqual(scenario.baseline_seconds + sum(window.recovery_end_seconds
                         - window.start_seconds for window in scenario.trials), 600)

    def test_directions_and_axis_values_are_independent(self):
        scenario = l09_schedule.load_l09_scenario()
        by_direction = {}
        for window in scenario.trials:
            by_direction.setdefault(window.direction, []).append(window.impairment)
        self.assertEqual(set(by_direction), set(l09_schedule.DIRECTIONS))
        expected = expected_settings()
        for direction in l09_schedule.DIRECTIONS:
            self.assertEqual(by_direction[direction], expected)

    def test_graph_and_role_selection_is_stable(self):
        first = l09_schedule.load_l09_scenario()
        second = l09_schedule.load_l09_scenario()
        self.assertEqual(first, second)
        room = l09_plan()['rooms'][0]
        publishers = set(room['publishers'])
        edges = dict(room['subscriptions'])
        self.assertIn(first.sender, publishers)
        self.assertNotIn(first.viewer, publishers)
        self.assertEqual(edges[first.viewer], first.sender)
        self.assertIsNotNone(first.comparison_same_source)
        self.assertIsNotNone(first.comparison_other_source)
        self.assertNotIn(first.comparison_same_source, (first.sender, first.viewer))
        self.assertNotIn(first.comparison_other_source, (first.sender, first.viewer))
        self.assertEqual(edges[first.comparison_same_source], first.sender)
        self.assertNotEqual(edges[first.comparison_other_source], first.sender)

    def test_malformed_plans_are_rejected(self):
        base = l09_plan()
        cases = []
        mutated = copy.deepcopy(base)
        mutated['rooms'][0]['subscriptions'][0] = ('R1-U01', 'R1-U99')
        cases.append(mutated)
        mutated = copy.deepcopy(base)
        mutated['rooms'][0]['subscriptions'][0] = ('R1-U01', 'R1-U01')
        cases.append(mutated)
        mutated = copy.deepcopy(base)
        mutated['rooms'].append(copy.deepcopy(mutated['rooms'][0]))
        cases.append(mutated)
        mutated = copy.deepcopy(base)
        mutated['rooms'][0]['members'] = mutated['rooms'][0]['members'][:19]
        cases.append(mutated)
        mutated = copy.deepcopy(base)
        mutated['phases_seconds'] = dict(mutated['phases_seconds'], steady=300)
        cases.append(mutated)
        mutated = copy.deepcopy(base)
        mutated['repeats'] = 2
        cases.append(mutated)
        for mutated in cases:
            with self.assertRaises(ValueError):
                l09_schedule.build_scenario(mutated)


    def test_graph_and_impairment_catalog_cannot_diverge(self):
        baseline = l09_plan()
        non_publisher = copy.deepcopy(baseline)
        edge = ('R1-U01', 'R1-U20')
        non_publisher['rooms'][0]['subscriptions'][0] = edge
        non_publisher['subscriptions'][0] = edge
        graph = copy.deepcopy(baseline)
        graph['subscriptions'] = [('unknown', 'source')]
        bandwidth = copy.deepcopy(baseline)
        bandwidth['profile']['impairments'][0]['bandwidth_kbps'] = [9999]
        missing_target = copy.deepcopy(baseline)
        missing_target['profile']['impairments'].pop()
        for invalid in (non_publisher, graph, bandwidth, missing_target):
            with self.assertRaises(ValueError):
                l09_schedule.build_scenario(invalid)

if __name__ == '__main__':
    unittest.main()