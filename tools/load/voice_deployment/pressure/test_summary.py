import unittest

from .summary import summarize


class SummaryTest(unittest.TestCase):
    def test_only_complete_same_build_media_samples_are_accepted(self):
        image = 'sha256:' + 'b' * 64
        images = dict.fromkeys(('api', 'db', 'sfu', 'egress'), image)
        report = dict(outcome='DIAGNOSTIC_PASS', resource_clock='host_monotonic_ms',
                      resource_window_start_ms=1000, resource_window_end_ms=13000,
                      environment=dict(services={k: dict(image=image) for k in ('api', 'db', 'sfu')}))

        def row(t):
            fields = ('rx_drops tx_drops rx_bytes tx_bytes cpu_usec throttled_usec processes '
                      'fd_sum rss_sum_bytes tcp_send_queue tcp_receive_queue udp_send_queue '
                      'udp_receive_queue udp_open_socket_drops').split()
            service = dict.fromkeys(fields, t)
            return dict(start_ms=t, end_ms=t + 20, services=dict.fromkeys(images, service))

        rows = [dict(images=images), *(row(t) for t in (999, 3000, 6000, 9000, 12999))]
        result = summarize(report, rows)
        self.assertEqual(result['samples'], 3)
        self.assertEqual(result['peak']['api']['fd_sum'], 9000)
        self.assertEqual(result['delta']['sfu']['rx_bytes'], 6000)
        with self.assertRaises(ValueError):
            summarize(report, rows[:4])
        images['sfu'] = 'sha256:' + '0' * 64
        with self.assertRaises(ValueError):
            summarize(report, rows)
