import unittest

from tools.load.screen_share_matrix.l09_netem import (BANDWIDTH_KBPS, JITTER_MS,
    LOSS_PERCENT, RTT_MS, Direction, Impairment, compile_trial, derived_enter_percent)

UPLINK = Direction('sender-uplink', '10.66.0.10', '10.66.0.5', '10.66.0.0/24')
DOWNLINK = Direction('one-receiver-downlink', '10.66.0.5', '10.66.0.20', '10.66.0.0/24')
CHILD = ['tc', 'qdisc', 'add', 'dev', 'eth0', 'parent', '1:3', 'handle', '30:']


class L09NetemTest(unittest.TestCase):
    def test_directions_target_exact_ports_and_control_stays_in_healthy_class(self):
        up = compile_trial(UPLINK, Impairment('bandwidth', bandwidth_kbps=2500))
        down = compile_trial(DOWNLINK, Impairment('loss', loss_percent=3))
        root, _, filt = up['creation']
        dfilt = down['creation'][2]
        self.assertEqual(root[:9], ['tc', 'qdisc', 'add', 'dev', 'eth0', 'root', 'handle', '1:', 'prio'])
        self.assertEqual(root[-17:], ['priomap'] + ['0'] * 16)
        self.assertEqual(filt[-12:], ['match', 'ip', 'protocol', '17', '0xff', 'match', 'ip',
                                      'dport', '7882', '0xffff', 'flowid', '1:3'])
        self.assertEqual(dfilt[-12:], ['match', 'ip', 'protocol', '17', '0xff', 'match', 'ip',
                                       'sport', '7882', '0xffff', 'flowid', '1:3'])
        self.assertEqual(filt[filt.index('src') + 1], '10.66.0.10/32')
        self.assertEqual(filt[filt.index('dst') + 1], '10.66.0.5/32')
        self.assertEqual(dfilt[dfilt.index('src') + 1], '10.66.0.5/32')
        self.assertEqual(dfilt[dfilt.index('dst') + 1], '10.66.0.20/32')
        self.assertEqual(up['removal'], [['tc', 'qdisc', 'del', 'dev', 'eth0', 'root']])
        self.assertTrue(all('replace' not in argv and 'change' not in argv
                            for group in ('creation', 'status', 'removal') for argv in up[group]))
        self.assertEqual(up['outcome'], 'NOT_RUN')

    def test_rate_and_loss_encodings_are_exact(self):
        for kbps in BANDWIDTH_KBPS:
            shape = compile_trial(UPLINK, Impairment('bandwidth', bandwidth_kbps=kbps))['creation'][1]
            self.assertEqual(shape, CHILD + ['netem', 'limit', '120', 'rate', f'{kbps}kbit'])
        for pct in LOSS_PERCENT:
            plan = compile_trial(UPLINK, Impairment('loss', loss_percent=pct))
            shape, model = plan['creation'][1], plan['receipt']['loss_model']
            self.assertAlmostEqual(derived_enter_percent(pct), {1: 20 / 89, 3: 60 / 87}[pct])
            enter = f'{derived_enter_percent(pct):.6f}%'
            self.assertEqual(shape, CHILD + ['netem', 'limit', '120', 'loss', 'gemodel',
                                             enter, '20%', '90%', '0%', 'seed', str(model['seed'])])
            self.assertEqual((model['exit_percent'], model['bad_state_loss_percent'],
                              model['good_state_loss_percent']), (20.0, 90.0, 0))
            again = compile_trial(UPLINK, Impairment('loss', loss_percent=pct))
            self.assertEqual(model['seed'], again['receipt']['loss_model']['seed'])

    def test_rtt_round_trip_split_and_jitter(self):
        for rtt in RTT_MS:
            for direction in (UPLINK, DOWNLINK):
                shape = compile_trial(direction, Impairment('delay', rtt_ms=rtt))['creation'][1]
                self.assertEqual(shape, CHILD + ['netem', 'limit', '120', 'delay', f'{rtt / 2:g}ms'])
        jittered = compile_trial(UPLINK, Impairment('delay', rtt_ms=50, jitter_ms=10))
        self.assertEqual(jittered['creation'][1], CHILD + ['netem', 'limit', '120', 'delay',
                                                           '25ms', '5ms'])
        big = compile_trial(DOWNLINK, Impairment('delay', rtt_ms=150, jitter_ms=40))['creation'][1]
        self.assertEqual(big[-2:], ['75ms', '20ms'])
        receipt = jittered['receipt']
        self.assertEqual(receipt['units']['configured_base_ms'], 25.0)
        self.assertEqual(receipt['units']['configured_jitter_ms'], 5.0)
        self.assertEqual(receipt['requested'], {'axis': 'delay', 'rtt_ms': 50, 'jitter_ms': 10})
        plain = compile_trial(UPLINK, Impairment('delay', rtt_ms=50))['receipt']
        self.assertIsNone(plain['units']['configured_jitter_ms'])
        self.assertEqual(receipt['observed'], 'NOT_RUN')

    def test_malformed_and_out_of_namespace_input_is_rejected(self):
        for direction in (
                Direction('sender-downlink', '10.66.0.10', '10.66.0.5', '10.66.0.0/24'),
                Direction('sender-uplink', '127.0.0.1', '10.66.0.5', '127.0.0.0/24'),
                Direction('sender-uplink', '8.8.8.8', '10.66.0.5', '8.8.8.0/24'),
                Direction('sender-uplink', '172.32.0.10', '172.32.0.11', '172.32.0.0/24'),
                Direction('sender-uplink', '10.66.0.0', '10.66.0.5', '10.66.0.0/24'),
                Direction('sender-uplink', '10.66.0.255', '10.66.0.5', '10.66.0.0/24'),
                Direction('sender-uplink', '10.66.0.5', '10.66.0.5', '10.66.0.0/24'),
                Direction('sender-uplink', '10.66.0.10', '10.77.0.5', '10.66.0.0/24'),
                Direction('sender-uplink', '10.66.0.10', '10.66.0.5', '')):
            with self.assertRaises(ValueError):
                compile_trial(direction, Impairment('bandwidth', bandwidth_kbps=1000))
        for imp in (Impairment('bandwidth', bandwidth_kbps=1500),
                    Impairment('loss', loss_percent=2), Impairment('delay', rtt_ms=100),
                    Impairment('delay', rtt_ms=50, jitter_ms=20),
                    Impairment('bandwidth', bandwidth_kbps=2500, loss_percent=1),
                    Impairment('loss', loss_percent=3, rtt_ms=50),
                    Impairment('jitter', jitter_ms=10), Impairment('bandwidth')):
            with self.assertRaises(ValueError):
                compile_trial(UPLINK, imp)
        with self.assertRaises(ValueError):
            derived_enter_percent(5)

    def test_declared_levels_and_targets_match_checked_in_l09_plan(self):
        from tools.load.screen_share_matrix.planner import load_catalog
        l09 = next(p for p in load_catalog()['profiles'] if p['id'] == 'L09')
        self.assertEqual([axis['target'] for axis in l09['impairments']],
                         ['sender-uplink', 'one-receiver-downlink'])
        for axis in l09['impairments']:
            self.assertEqual(tuple(axis['bandwidth_kbps']), BANDWIDTH_KBPS)
            self.assertEqual(tuple(axis['loss_percent']), LOSS_PERCENT)
            self.assertEqual(tuple(axis['rtt_ms']), RTT_MS)
            self.assertEqual(tuple(axis['jitter_ms']), JITTER_MS)
            self.assertTrue(axis['burst_loss'])


if __name__ == '__main__':
    unittest.main()