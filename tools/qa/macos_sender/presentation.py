"""Offline arithmetic for owner-approved #666 M1. Never grants media acceptance."""
import argparse
import json
import math
import statistics
from pathlib import Path


def percentile(values, percent):
    return sorted(values)[math.ceil(len(values) * percent / 100) - 1]


def number(value):
    return type(value) in (float, int) and math.isfinite(value) and value >= 0


def measure(sample):
    frames = sample.get('presented_per_second')
    latency = sample.get('latency_ms')
    freeze = sample.get('max_freeze_ms')
    if (sample.get('network') != 'wired' or sample.get('warmup_seconds') != 30
            or (sample.get('width'), sample.get('height')) != (1920, 1080)
            or not isinstance(frames, list) or len(frames) != 300
            or not all(type(count) is int and count >= 0 for count in frames)
            or not isinstance(latency, list) or not latency or not all(map(number, latency))
            or not number(freeze)):
        raise ValueError('Incomplete 1080p60 presentation measurements')
    mean = statistics.mean(frames)
    low = percentile(frames, 5)
    high = percentile(latency, 95)
    return dict(repeat=sample['repeat'], mean_fps=mean, p5_fps=low,
                p95_latency_ms=high, max_freeze_ms=freeze, latency_samples=len(latency),
                within_limits=mean >= 59 and low >= 55 and high <= 250 and freeze <= 500)


def assess(samples):
    if (not isinstance(samples, list) or len(samples) != 3
            or any(not isinstance(row, dict) or type(row.get('repeat')) is not int for row in samples)
            or {row['repeat'] for row in samples} != {1, 2, 3}):
        raise ValueError('Provide three distinct repeats of the same matrix cell')
    results = [measure(sample) for sample in samples]
    return dict(scope='thresholds_only', repeats=results,
                within_limits=all(result['within_limits'] for result in results))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('measurements', type=Path)
    result = assess(json.loads(parser.parse_args().measurements.read_text(encoding='utf-8')))
    print(json.dumps(result, indent=2))
    if not result['within_limits']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
