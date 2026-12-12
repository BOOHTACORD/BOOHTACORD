"""Compile the checked-in L09 plan into one validated, immutable screen-share scenario.

Pure beyond reading the checked-in catalog as input; no shell, containers, or commands.
Three runner domains: the publishing actor, its selected viewer, and unaffected actors.
Twelve contiguous trial windows (60 s baseline + 12 x 45 s) span the 600 s steady phase,
offsets relative to that steady start. Planned deadlines only: the runner must still
measure each actual phase and apply the compiled argv from l09_netem per direction.
"""
from dataclasses import dataclass
from typing import Optional, Tuple

from tools.load.screen_share_matrix import planner
from tools.load.screen_share_matrix.l09_netem import (BANDWIDTH_KBPS, JITTER_MS, LOSS_PERCENT,
    RTT_MS, Impairment, validate_impairment)
from tools.load.screen_share_matrix.l09_schedule_contract import validate_contract

DIRECTIONS = ('sender-uplink', 'one-receiver-downlink')
BASELINE_SECONDS, APPLIED_SECONDS, RECOVERY_SECONDS, REPEATS = 60, 30, 15, 3
EXPECTED_PHASES = {'warmup': 30, 'ramp': 60, 'steady': 600, 'cooldown': 30}
PUBLISHING, SELECTED_VIEWER, UNAFFECTED = 'publishing-actor', 'selected-viewer', 'unaffected'


@dataclass(frozen=True)
class TrialWindow:
    direction: str
    impairment: Impairment
    start_seconds: int
    applied_end_seconds: int
    recovery_end_seconds: int


@dataclass(frozen=True)
class Scenario:
    schema_version: int
    profile_id: str
    repeats: int
    baseline_seconds: int
    sender: str
    viewer: str
    comparison_same_source: Optional[str]
    comparison_other_source: Optional[str]
    domains: Tuple[Tuple[str, str], ...]
    trials: Tuple[TrialWindow, ...]


def _impairment_settings():
    """Distinct one-axis settings drawn from the checked-in compiler enums."""
    out = [Impairment('bandwidth', bandwidth_kbps=k) for k in BANDWIDTH_KBPS]
    out += [Impairment('loss', loss_percent=p) for p in LOSS_PERCENT]
    out += [Impairment('delay', rtt_ms=r, jitter_ms=j) for r, j in zip(RTT_MS, JITTER_MS)]
    for imp in out:
        validate_impairment(imp)
    if len({(i.axis, i.bandwidth_kbps, i.loss_percent, i.rtt_ms, i.jitter_ms) for i in out}) != len(out):
        raise ValueError('impairment axis settings must be distinct')
    return out


def _select_roles(members, publishers, edges):
    """Deterministic sender/viewer pair, preferring a viewer that is not a publisher."""
    known = set(members)
    for viewer, source in edges:
        if viewer not in known or source not in known:
            raise ValueError(f'unknown actor ID in edge {viewer} -> {source}')
        if viewer == source:
            raise ValueError(f'self edges are not allowed: {viewer}')
    candidates = sorted((v, s) for v, s in edges if v not in publishers)
    if not candidates:
        raise ValueError('L09 needs a non-publishing viewer')
    viewer, sender = candidates[0]
    same = sorted(v for v, s in edges if s == sender and v not in (viewer, sender))
    other = sorted(v for v, s in edges if s != sender and v not in (viewer, sender))
    return sender, viewer, (same[0] if same else None), (other[0] if other else None)


def _trial_windows():
    """Contiguous baseline + 12 independent windows summing to exactly the steady phase."""
    settings = _impairment_settings()
    windows, offset = [], BASELINE_SECONDS
    for direction in DIRECTIONS:
        for imp in settings:
            applied_end = offset + APPLIED_SECONDS
            windows.append(TrialWindow(direction, imp, offset, applied_end, applied_end + RECOVERY_SECONDS))
            offset = applied_end + RECOVERY_SECONDS
    if offset != EXPECTED_PHASES['steady']:
        raise ValueError('trial windows must sum exactly to the 600 s steady phase')
    return tuple(windows)


def build_scenario(plan):
    """Validate one plan dict and return the immutable L09 scenario; pure, no I/O."""
    profile = plan.get('profile') or {}
    if plan.get('schema_version') != 1 or profile.get('id') != 'L09':
        raise ValueError('need the schema 1 L09 plan from the checked-in catalog')
    rooms = plan.get('rooms') or []
    if len(rooms) != 1:
        raise ValueError('L09 needs exactly one room')
    room = rooms[0]
    members = room.get('members') or []
    publishers = room.get('publishers') or []
    edges = validate_contract(plan, profile, room)
    if len(members) != 20 or len(set(members)) != 20:
        raise ValueError('L09 needs 20 distinct actors')
    if len(publishers) != 10 or len(set(publishers)) != 10 or not set(publishers) <= set(members):
        raise ValueError('L09 needs 10 unique publishers drawn from the members')
    viewers = [v for v, _ in edges]
    if len(edges) != 20 or len(set(viewers)) != 20 or set(viewers) != set(members):
        raise ValueError('each of the 20 distinct viewers needs one source edge')
    phases = plan.get('phases_seconds') or {}
    if any(phases.get(k) != v for k, v in EXPECTED_PHASES.items()) or plan.get('repeats') != REPEATS:
        raise ValueError('need phase catalog 30/60/600/30 with three repetitions')
    sender, viewer, same, other = _select_roles(members, publishers, edges)
    domains = tuple((m, PUBLISHING if m == sender else SELECTED_VIEWER if m == viewer else UNAFFECTED)
                    for m in members)
    return Scenario(plan['schema_version'], 'L09', plan['repeats'], BASELINE_SECONDS, sender, viewer,
                    same, other, domains, _trial_windows())


def load_l09_scenario():
    """Read the checked-in catalog as input and build the validated L09 scenario."""
    return build_scenario(planner.plan_profile(planner.load_catalog(), 'L09'))