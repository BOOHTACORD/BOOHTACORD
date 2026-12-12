"""Validate the immutable L10 media graph and its bounded soak schedule."""

from collections import Counter
from dataclasses import dataclass

PROFILE_ID = 'L10'
EXPECTED_PHASES = {'warmup': 30, 'ramp': 60, 'steady': 600, 'cooldown': 30, 'soak': 7200}
FAULT_MAX_EVENTS = 1
FAULT_SPECS = (('single-reconnect', 1800, FAULT_MAX_EVENTS),
               ('preview-endpoint-unavailable', 3600, FAULT_MAX_EVENTS))


@dataclass(frozen=True)
class PhasePlan:
    warmup_seconds: int
    ramp_seconds: int
    steady_min_seconds: int
    cooldown_seconds: int
    soak_seconds: int


@dataclass(frozen=True)
class FaultEvent:
    kind: str
    offset_seconds: int
    max_events: int


@dataclass(frozen=True)
class FaultActors:
    reconnect_target: str
    reconnect_publisher: str
    control_actor: str


@dataclass(frozen=True)
class L10Schedule:
    profile_id: str
    room_count: int
    participants: int
    publishers: int
    repeats: int
    phases: PhasePlan
    faults: tuple[FaultEvent, ...]
    actors: FaultActors
    subscriptions: tuple[tuple[str, str], ...]


def _integers_match(values, expected):
    return isinstance(values, dict) and all(type(values.get(key)) is int and values[key] == value
                                            for key, value in expected.items())


def _actor_ids(value, count):
    if not isinstance(value, (list, tuple)) or len(value) != count or not all(isinstance(actor, str) and actor.strip() for actor in value):
        raise ValueError(f'L10 requires {count} valid actor identities')
    if len(set(value)) != count:
        raise ValueError(f'L10 requires {count} unique actor identities')
    return tuple(value)


def _pairs(value):
    if not isinstance(value, (list, tuple)) or len(value) != 20:
        raise ValueError('L10 requires 20 subscription edges')
    return tuple(_actor_ids(edge, 2) for edge in value)


def _graph(plan):
    rooms = plan.get('rooms')
    if not isinstance(rooms, (list, tuple)) or len(rooms) != 1 or not isinstance(rooms[0], dict):
        raise ValueError('L10 requires exactly one room')
    room = rooms[0]
    members, publishers = _actor_ids(room.get('members'), 20), _actor_ids(room.get('publishers'), 10)
    if not set(publishers) <= set(members):
        raise ValueError('L10 publishers must be room actors')
    edges = _pairs(room.get('subscriptions'))
    if _pairs(plan.get('subscriptions')) != edges:
        raise ValueError('L10 flat plan must exactly match the room graph')
    assignments = dict(edges)
    if set(assignments) != set(members) or Counter(assignments.values()) != Counter(dict.fromkeys(publishers, 2)):
        raise ValueError('L10 requires one non-self selection per actor and two viewers per publisher')
    target, control = [actor for actor in members if actor not in publishers][:2]
    return edges, FaultActors(target, assignments[target], control)


def _faults(profile):
    declared = profile.get('faults')
    if not isinstance(declared, (list, tuple)) or len(declared) != len(FAULT_SPECS):
        raise ValueError('L10 must declare exactly two fault events')
    for event, (kind, offset, maximum) in zip(declared, FAULT_SPECS, strict=True):
        if not _integers_match(event, {'at_seconds': offset, 'max_events': maximum}) or event.get('kind') != kind:
            raise ValueError(f'expected L10 fault {kind} at {offset}s with max_events={maximum}')
    return tuple(FaultEvent(*spec) for spec in FAULT_SPECS)


def build_l10_schedule(plan):
    if not _integers_match(plan, {'participants': 20, 'publishers': 10, 'repeats': 1, 'max_subscriptions_per_viewer': 1}):
        raise ValueError('L10 requires 20 actors, 10 publishers, one repetition and one selection per viewer')
    profile = plan.get('profile')
    if not _integers_match(profile, {'participants': 20, 'subscriptions_per_viewer': 1}) or profile.get('id') != PROFILE_ID:
        raise ValueError('L10 schedule requires the L10 profile')
    rooms = profile.get('rooms')
    if not isinstance(rooms, list) or len(rooms) != 1 or not _integers_match(rooms[0], {'participants': 20, 'publishers': 10}):
        raise ValueError('L10 profile must declare one room with 20 actors and 10 publishers')
    if profile.get('impairments') != [] or profile.get('subscription_pattern') != 'balanced':
        raise ValueError('L10 requires balanced subscriptions and no network impairment')
    phases = plan.get('phases_seconds')
    if not _integers_match(phases, EXPECTED_PHASES) or phases.keys() != EXPECTED_PHASES.keys():
        raise ValueError('L10 requires the declared warmup, ramp, steady, cooldown and soak durations')
    edges, actors = _graph(plan)
    return L10Schedule(PROFILE_ID, 1, 20, 10, 1, PhasePlan(*EXPECTED_PHASES.values()), _faults(profile), actors, edges)
