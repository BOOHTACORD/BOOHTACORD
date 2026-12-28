"""Only anonymous totals from the owned container namespaces may leave the sampler."""
import unittest

from .linux import counters, cgroup_path


class PressureTest(unittest.TestCase):
    def test_namespace_queues_exclude_listen_backlog_and_loopback(self):
        def row(state, queues):
            return f'1: hidden hidden {state} {queues} 00:0 0 0 0 12 1 pointer 3'

        sockets = {'tcp': [row('0A', '0:100'), row('01', 'B:3')],
                   'tcp6': [], 'udp': [row('07', '2:A')], 'udp6': []}
        fields = '10 9 2 3 0 0 0 0 20 1 4 5 0 0 0 0'
        result = counters(['lo: ' + fields, 'eth0: ' + fields], sockets)
        self.assertEqual(result, dict(rx_bytes=10, tx_bytes=20, rx_drops=3, tx_drops=5,
                                      tcp_send_queue=11, tcp_receive_queue=3,
                                      udp_send_queue=2, udp_receive_queue=10,
                                      udp_open_socket_drops=3))
        with self.assertRaises(ValueError):
            counters(['lo: ' + fields], sockets)

    def test_rejects_host_and_wrong_container_scopes(self):
        identity = 'a' * 64
        scope = f'0::/system.slice/docker-{identity}.scope'
        self.assertEqual(cgroup_path(identity, scope), scope[3:])
        for foreign in ['0::/', '0::/init.scope', scope + '/child', scope.replace('aa', 'bb')]:
            with self.assertRaises(ValueError):
                cgroup_path(identity, foreign)
