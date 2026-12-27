"""Diagnostic distributions and pre-teardown proof on the owned database."""

from tools.load.guard.ownership import query
from .plan import ROOM_COUNT


def _p95(samples, count):
    if (not isinstance(samples, list) or not samples or len(samples) != count
            or any(type(ms) is not int or ms < 0 for ms in samples)):
        raise RuntimeError('invalid-latency-samples')
    # Nearest rank. Five room samples deliberately report the slowest readback.
    return sorted(samples)[(95 * count - 1) // 100]


def latency(data, count, with_activity, room_count=ROOM_COUNT):
    summary = dict(join_p95_ms=_p95(data.get('joinMs'), count))
    if with_activity:
        summary.update(text_readback_p95_ms=_p95(data.get('textReadbackMs'), room_count),
                       dm_readback_p95_ms=_p95(data.get('dmReadbackMs'), room_count),
                       text_ws_p95_ms=_p95(data.get('textWsMs'), room_count),
                       dm_ws_p95_ms=_p95(data.get('dmWsMs'), room_count))
    return summary


def released(stack, count):
    # Check all leases, including superseded transports after reconnect. A wiped
    # table is not proof of clean exits by every actor.
    state = query(stack, """
        SELECT count(DISTINCT user_id) FILTER (WHERE revocation_reason = 'VOLUNTARY_LEAVE'),
               count(*) FILTER (WHERE revoked_at IS NULL)
        FROM voice_leases;
    """)
    if state != f'{count}|0':
        raise RuntimeError('unreleased-voice-leases')
    return 0
