"""Plan the voice deployment from a disposable fixture."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass

FULL_PROFILE = "full"
SINGLE_ROOM_PROFILE = "room-20"
DIAGNOSTIC_PROFILE = "diagnostic"
ROOM_COUNT = 5
ACTORS_PER_ROOM = 20
TOTAL_ACTORS = ROOM_COUNT * ACTORS_PER_ROOM
MIN_DIAGNOSTIC_ACTORS = ROOM_COUNT * 2
RECONNECT_ROOM_ORDINAL = 1
FULL_ACCEPTANCE_MARKER = "voice-deployment-full-100"
DIAGNOSTIC_ACCEPTANCE_MARKER = "voice-deployment-diagnostic"
SINGLE_DEPLOYMENT_SCOPE = "single-deployment"


class PlanError(ValueError):
    """Raised when fixture input cannot yield a valid single-deployment plan."""


@dataclass(frozen=True)
class RoomPlan:
    room_ordinal: int
    actor_ordinals: tuple
    sender_ordinal: int
    listener_ordinals: tuple


@dataclass(frozen=True)
class Plan:
    profile: str
    acceptance_marker: str
    deployment_scope: str
    actor_ordinals: tuple
    rooms: tuple
    text_subjects: tuple
    dm_subjects: tuple
    reconnect_room_ordinal: int
    reconnect_viewer_ordinal: int


def _validate_inputs(accounts, rooms, expected_rooms) -> None:
    if isinstance(accounts, (str, bytes)) or not isinstance(accounts, Sequence):
        raise PlanError("accounts must be an ordered sequence of account records")
    if isinstance(rooms, (str, bytes)) or not isinstance(rooms, Sequence):
        raise PlanError("rooms must be an ordered sequence of room IDs")
    if len(rooms) != expected_rooms:
        raise PlanError(f"expected exactly {expected_rooms} rooms")
    account_ids, logins, room_ids = set(), set(), set()
    fields = ("ID", "Login", "Password")
    for account in accounts:
        values = tuple(account.get(field) for field in fields) if isinstance(account, Mapping) else ()
        if not values:
            raise PlanError("malformed account record: expected a mapping")
        if any(not isinstance(value, str) or not value.strip() for value in values):
            raise PlanError("malformed account record: missing usable identity or credentials")
        account_id, login, _ = values
        if account_id in account_ids:
            raise PlanError("duplicate account ID")
        if login in logins:
            raise PlanError("duplicate account login")
        account_ids.add(account_id)
        logins.add(login)
    for room in rooms:
        if not isinstance(room, str) or not room.strip():
            raise PlanError("malformed room ID")
        if room in room_ids:
            raise PlanError("duplicate room ID")
        room_ids.add(room)


def _reject_cross_room(dependencies: Iterable, room_of: Mapping) -> None:
    if not isinstance(dependencies, Iterable) or isinstance(dependencies, (str, bytes, Mapping)):
        raise PlanError("malformed dependency collection")
    for dependency in dependencies:
        if (isinstance(dependency, (str, bytes)) or not isinstance(dependency, Sequence)
                or len(dependency) != 2):
            raise PlanError("malformed dependency: expected an (actor, actor) ordinal pair")
        for ordinal in dependency:
            if isinstance(ordinal, bool) or not isinstance(ordinal, int) or ordinal not in room_of:
                raise PlanError("dependency references an unadmitted actor ordinal")
        if room_of[dependency[0]] != room_of[dependency[1]]:
            raise PlanError("cross-room dependency rejected")


def build_plan(accounts, rooms, *, profile=FULL_PROFILE, dependencies=()):
    if profile not in (FULL_PROFILE, DIAGNOSTIC_PROFILE, SINGLE_ROOM_PROFILE):
        raise PlanError("unknown deployment profile")
    room_count = 1 if profile == SINGLE_ROOM_PROFILE else ROOM_COUNT
    _validate_inputs(accounts, rooms, room_count)
    if profile == SINGLE_ROOM_PROFILE and len(accounts) != ACTORS_PER_ROOM:
        raise PlanError("single room requires exactly 20 admitted actors")
    admitted = len(accounts)
    if profile == FULL_PROFILE and admitted != TOTAL_ACTORS:
        raise PlanError("full profile requires exactly 100 admitted actors")
    if profile == DIAGNOSTIC_PROFILE and not MIN_DIAGNOSTIC_ACTORS <= admitted <= TOTAL_ACTORS:
        raise PlanError("diagnostic requires 10..100 admitted actors")
    if admitted % room_count:
        raise PlanError("admitted actors do not divide evenly across the rooms")
    per_room = admitted // room_count
    room_of, room_plans = {}, []
    for index in range(room_count):
        ordinals = tuple(range(index * per_room + 1, (index + 1) * per_room + 1))
        room_of.update((ordinal, index + 1) for ordinal in ordinals)
        room_plans.append(RoomPlan(index + 1, ordinals, ordinals[0], ordinals[1:]))
    _reject_cross_room(dependencies, room_of)
    rooms_tuple = tuple(room_plans)
    viewer = rooms_tuple[RECONNECT_ROOM_ORDINAL - 1].actor_ordinals[-1]
    marker = FULL_ACCEPTANCE_MARKER if profile == FULL_PROFILE else DIAGNOSTIC_ACCEPTANCE_MARKER
    text_subjects = tuple((room.room_ordinal, room.sender_ordinal) for room in rooms_tuple)
    dm_subjects = tuple((room.room_ordinal, room.sender_ordinal, room.listener_ordinals[0]) for room in rooms_tuple)
    return Plan(profile=profile, acceptance_marker=marker,
                deployment_scope=SINGLE_DEPLOYMENT_SCOPE,
                actor_ordinals=tuple(ordinal for room in rooms_tuple for ordinal in room.actor_ordinals),
                rooms=rooms_tuple, text_subjects=text_subjects, dm_subjects=dm_subjects,
                reconnect_room_ordinal=RECONNECT_ROOM_ORDINAL, reconnect_viewer_ordinal=viewer)
