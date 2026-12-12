"""Contract tests for the queue-pressure Prometheus parsing leaf."""
import dataclasses
import unittest

from tools.qa.tracing_flow.queue_pressure.metrics import QueueParseError, QueueSnapshot, proves_pressure, read_queue

NOISY_SIZE = 'otelcol_exporter_queue_size{service.name="collector",job="disposable",exporter="otlphttp/tempo"} 7 1765483200'
NOISY = '''# HELP otelcol_exporter_queue_size Current size of the sender queue.
# TYPE otelcol_exporter_queue_size gauge
up 1
otelcol_exporter_sent_spans{exporter="otlphttp/tempo"} 42
%s
otelcol_exporter_queue_capacity{exporter="otlphttp/tempo"} 128
otelcol_exporter_enqueue_failed_spans{exporter="otlp/tempo"} 9
otelcol_exporter_enqueue_failed_spans{exporter="otlphttp/other"} notanumber
# TYPE otelcol_exporter_enqueue_failed_spans counter
otelcol_exporter_enqueue_failed_spans{exporter="otlphttp/tempo"} 0
go_gc_duration_seconds{quantile="0"} 1e-07
''' % NOISY_SIZE

BEFORE = QueueSnapshot(size=7, capacity=128, failed_spans=0)
FULL = QueueSnapshot(size=128, capacity=128, failed_spans=3)


def exposition(size, capacity, failed):
    return ('otelcol_exporter_queue_size{exporter="otlphttp/tempo"} %s\n'
            'otelcol_exporter_queue_capacity{exporter="otlphttp/tempo"} %s\n'
            'otelcol_exporter_enqueue_failed_spans{exporter="otlphttp/tempo"} %s\n'
            % (size, capacity, failed))


class QueueMetricsTests(unittest.TestCase):
    def test_reads_queue_from_noisy_exposition(self):
        snapshot = read_queue(NOISY)
        self.assertEqual((snapshot.size, snapshot.capacity, snapshot.failed_spans), (7, 128, 0))

    def test_label_order_and_timestamp_do_not_matter(self):
        plain = NOISY.replace(NOISY_SIZE, 'otelcol_exporter_queue_size{exporter="otlphttp/tempo"} 7')
        self.assertEqual(read_queue(plain), read_queue(NOISY))

    def test_missing_series_fail(self):
        for drop in ('otelcol_exporter_queue_size', 'otelcol_exporter_queue_capacity',
                     'otelcol_exporter_enqueue_failed_spans'):
            with self.subTest(series=drop), self.assertRaises(QueueParseError):
                text = ''.join(line + '\n' for line in NOISY.splitlines()
                               if not line.startswith(drop + '{'))
                read_queue(text)
        with self.assertRaises(QueueParseError):
            read_queue('')

    def test_ambiguous_or_duplicate_samples_fail(self):
        with self.assertRaises(QueueParseError):
            read_queue(NOISY + 'otelcol_exporter_queue_size{exporter="otlphttp/tempo"} 8\n')
        with self.assertRaises(QueueParseError):
            read_queue(exposition('7 8 9', '128', '0'))

    def test_invalid_values_rejected(self):
        for value in ('-1', '1.5', 'NaN', '+Inf', 'abc'):
            with self.subTest(value=value), self.assertRaises(QueueParseError):
                read_queue(exposition('7', value, '0'))

    def test_proves_pressure_end_to_end(self):
        before = read_queue(exposition(7, 128, 0))
        after = read_queue(exposition(128, 128, 2))
        self.assertTrue(proves_pressure(before, after, 128))

    def test_does_not_prove_pressure(self):
        cases = [
            (None, FULL),
            (BEFORE, None),
            (QueueSnapshot(128, 128, 0), FULL),
            (QueueSnapshot(10, 128, 0), QueueSnapshot(127, 128, 5)),
            (QueueSnapshot(10, 128, 4), QueueSnapshot(128, 128, 4)),
            (QueueSnapshot(10, 128, 9), QueueSnapshot(128, 128, 2)),
            (QueueSnapshot(10, 64, 0), QueueSnapshot(128, 64, 5)),
            (QueueSnapshot(10, 128, 0), QueueSnapshot(128, 256, 5)),
        ]
        for before, after in cases:
            with self.subTest(before=before, after=after):
                self.assertFalse(proves_pressure(before, after, 128))

    def test_snapshot_is_frozen(self):
        snapshot = read_queue(exposition(7, 128, 0))
        with self.assertRaises(dataclasses.FrozenInstanceError):
            snapshot.size = 9
