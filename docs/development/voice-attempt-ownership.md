# Voice attempt ownership — #876

Baseline: master `d6ef0044b8c8b69195ae3e2eeece15fc02d367af`, including #871.
This document covers admission/connection cancellation and its owned resources.
It does not redefine retry/deadline/ACL, screen capture, DSP or background policy.
Baseline #883 adds preservation tests; Web #885 and the following Flutter packet
provide the owners. Local acceptance is recorded below; hosted CI and merge of
both production packets remain the final delivery gates.

## Baseline command and resource inventory

| Trigger | Web implementation / writes | Flutter implementation / writes |
| --- | --- | --- |
| Join | connection_state/store → join → VoiceSessionAdmission; phase, active snapshot, terminal generation, origin lock | admission/join_user → prepare/join/setup_room/enable; operation revision, pending flag, lease, pending/active Room, phase/channel |
| SDK reconnect | connection_lifecycle observer; phase, recovery target | room_events/connection callback; phase, subscription/microphone sync |
| Terminal transport failure | VoiceSessionAdmission cleanup → observer → VoiceRecoveryLoop; exact lease + desired channel | connection_close/disconnect → cleanup → recovery; exact lease + desired channel |
| Leave | store → voice_connection_leave; terminal generation, pending settlement, active cleanup | connection_close/leave → cleanup; operation revision, closing single-flight, captured Room/lease |
| Logout/account switch | workspace teardown/session-expiry → leave/disconnectLocal + bindControllerAccount | SessionScope boundary + leave; SessionTicket invalidates late admission |
| Revoke | disconnect_notice/revocation, exact-lease pending reasons and notice | lease_events/revocation, exact-lease pending reasons and notice |
| Recovery | recovery_attempt uses original channel, fresh credential/lease and transfer=false; timer/intent owned by VoiceRecoveryLoop | connection_close/recovery uses original channel, fresh credential/lease and transfer=false; generation/timer/intent in VoiceRecoveryState |

Web now composes one per-store owner from `attempt_owner/controller.ts`. It owns
phase, active reference, terminal generation, pending admission, revocation and
recovery orchestration. Public phase/active/notice are shallow read-only views;
SDK Room identity is preserved. PTT changes are accepted only for the current
active snapshot. Microphone promotion reports a domain transition callback.
The previous join/lifecycle/leave/revocation entrypoints forward to this same
implementation while their consumers migrate. There is no second runtime.

Flutter now keeps pilot phase/channel, admission/Room/lease/recovery fields in
one private attempt-owner library. AppVoiceControlsAccess setters are removed;
its terminal tracker is a live read-only view. A hidden test-only capability
preserves fixture setup without exposing writers to application consumers.

Preserve the existing ownership inside VoiceSession for its admitted Room and
lease. The connection owner orchestrates that media adapter and owns the public
connection view; UI has no raw lifecycle setters. Flutter's owner commands must
own transitions and captured resource identities, rather than expose a generic
snapshot setter. Media controls stay independent and report domain transitions.

## Preservation corpus

[Shared sequences](../../tools/qa/voice_attempt/corpus.json) are consumed by
[Vitest](../../clients/web/src/voice/attempt_owner/corpus.spec.ts) and
[Flutter](../../clients/flutter/test/voice_scope/attempt_corpus_test.dart).
Both adapters invoke the actual connection/admission controllers with deferred
API/Room boundaries; they do not execute a second policy model. Flutter's audio
device channel is a synthetic port; this does not prove a physical audio route.

Version 1 checkpoints cover listener-only readiness, a server microphone
restriction, Leave/logout before credential completion, Leave/logout during
connect, account switches at both boundaries, repeated Leave and exact-lease
KICK during connect. Additional Web cases reject public lifecycle writes, reject
commands using an obsolete snapshot, close an admitted Room on disposal, and
complete an old disposed connection after a new owner is ready. Both original
and successor Room identity and exact lease cleanup are asserted. They assert room
creation/publication, final connection state and cleanup of a late candidate.
Promises/completers control completion order. There is no wall-clock race delay.

Completed local pilot acceptance includes successor-vs-old completion/cleanup,
controlled recovery cancellation, private writers and source-bound real-stack/
native runs. Exact-head hosted CI remains required. Existing recovery, ACL, PTT/deafen and screen regressions remain
binding; the shared sequences do not replace them.

## Integration boundary

At intake #785 had uncommitted reconnect fencing/SDK work in another worktree.
Its accepted #884 merge 74f9361 is the production baseline; the owner preserves
its tests and callbacks. No uncommitted code was copied from that worktree.

#648 retains long-outage/deployment acceptance; #785 retains background and
physical audio; #689 retains realtime cutover. Closing this structural pilot
cannot close those tasks or attest an installed release.

## Web defects found during preservation

Account binding previously cancelled recovery but left a pending initial join
valid. Both deferred account-switch cases failed before the fix. Binding a new
account now invalidates and settles the same captured admission cleanup as Leave,
using the existing `other` cancellation reason rather than user intent.

Disposing the store previously left its admitted Room connected. A regression
failed on the retained session; scope disposal now uses captured Leave cleanup
and rejects subsequent join commands. A separate controlled case proves late
old cleanup cannot disconnect the successor owner's Room. These are explicit
behavior fixes; retry intervals, server ACL and media processing are unchanged.


## Delayed SDK disconnect ownership

A controlled case confirmed that an old VoiceSession disconnect callback could
resume after stopScreenPreview, clear a newly admitted Room and end its media
context. It now rechecks the exact captured ActiveVoiceSession object after that
await; obsolete completion releases only its old lease and does not touch shared
controls or notify the successor's connection observer.

A second case confirmed premature IDLE while explicit Leave was still awaiting
cleanup. The owner now lets Leave settle its phase and ignores competing SDK
phase writes during LEAVING. This preserves admission single-flight. Both cases
failed before the guards and pass afterward; full Web tests/typecheck/build pass.
The original recovery cancellation sequences also pass on the preserved b85
implementation, without a new retry or transfer policy.

## Diagnostic context follows the same captured attempt

`attempt_owner/media_context.ts` retains a private ending capability per exact
admitted ActiveVoiceSession. Pending API and settled SDK paths recheck captured
account/generation, media, lease and flow before binding/ending diagnostic
correlation. A delayed old failure or shutdown cannot erase the successor's
context. This preserves existing trace fields/outcomes and changes no SDK media
operations. Three controlled actual-controller cases were RED before this guard;
current corpus/full Web/build pass. Earlier runtime receipts keep their source
identity; exact-current hosted runtime/CI remains the delivery gate.

The diagnostic ending capability also has an opaque per-attempt identity: reuse of
lease/flow correlation identifiers cannot let an old completion end a successor.
Initially unknown verified session binding/installation may still be adopted.

## Flutter owner packet (implementation; delivery acceptance pending)

`lifecycle/controller.dart` is a public forwarding entrypoint to one Dart library,
`attempt_owner/controller.dart`. VoiceController, its VoiceState and attempt state
share that library's private fields. The former admission/close/event modules
forward to the same implementation; there is no duplicate runtime or generic
public snapshot setter.

The native owner owns phase/channel, Room/pending Room/listeners, lease,
admission/closing flags, attempt revision, disposal and recovery state/timer.
Public getters retain SDK object identity. Revocation and released-lease views
are unmodifiable. The recovery timer is private. Microphone and screen owners
retain their separate revisions, flags and effects; FGS, DSP and SDK policies
are unchanged.

Allowed writers are the owner library's admission preparation/adoption/failure/
finalization commands, leave/cleanup/disposal/recovery commands, exact revocation
and bound Room callbacks. Microphone publication/background-listener promotion
uses commands in that same library. Independent microphone/capture/screen
implementation remains outside it. Effects retain their original ordering;
completion checks still require the captured SessionTicket and attempt/recovery
revision, with exact candidate/lease/listener identity.

AppVoiceControlsAccess no longer has phase/channel setters. Existing white-box
tests seed state through a separate `@visibleForTesting` fixture capability hidden
by normal production exports; application code has zero consumers. 138 fixture
assignments were migrated. A reverse text check proves original assertions and
all non-setup text unchanged in 31 files. Shared corpus tests drive actual
commands without that fixture capability. Public dynamic setters and collection
mutators are rejected in focused tests.

The #785 integration candidate is `ef479b665cd24dd364ab6d65221be790135a138c`,
then `01b90ed519fd1ce20cebc771d115cf27e7b0cde1` with merged #883 tests. It retains
its reconnect fencing and ICE changes; no uncommitted code was copied from the
other worktree. Final accepted master integration remains a delivery gate.

### Native defects proven by controlled regressions

- A late credential updated microphoneAllowed before checking its ticket. The
  permission result is now adopted only after the current-attempt guard.
- An obsolete failure overwrote lastVoiceAdmissionFailure. Only its current
  owner records the failure; rejected duplicate admission cannot clear it.
- Old finalization stopped the global screen owner and could mark a released
  lease inside newer recovery state. Only current finalization performs those
  global effects; stale finalization still cleans its exact candidate/listeners
  and permitted old lease.
- Dispose disconnected its Room without releasing the admitted lease. Disposal
  now captures Room/pending Room/listeners/lease, clears its public resource view,
  settles local SDK cleanup and releases only that lease under its captured
  session scope. It does not rewrite screen/foreground lifecycle policy.

Shared data now also describes two successor interleavings and in-flight
recovery cancellation by Leave/account switch. TS/Dart adapters execute those
sequences on the actual owners using deferred completions and controlled time.
The original Web recovery implementation passes both cancellation sequences;
this is preservation evidence rather than a new retry policy.

Current local proof: original Flutter focused 80 PASS; migrated focused 104 PASS
plus the two shared recovery cases; full Windows-host app suite 2123 PASS with
three original conditional skips (native telemetry relay and two macOS updater
cases); standard CI analyzer exits 0 without errors/warnings. Native real-stack,
exact-source CI and final merge remain pending; unit tests do not attest physical
speech, installed-release behavior, Apple runtime or server deployment.

Final Flutter checkpoint: 117 focused tests, 2123 full PASS plus three original
conditional skips, analyzer exit 0. Two Windows and twelve Android original
drivers exited 0 (12 PASS, 2 PASS_SCOPED transport/FGS); final source-sized
listener/deafen captures were reviewed. See evidence for precise source/binary
identity and limits. Exact-head hosted CI and merge are still delivery gates.
