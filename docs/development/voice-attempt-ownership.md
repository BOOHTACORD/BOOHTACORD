# Voice attempt ownership — #876

Baseline: master `d6ef0044b8c8b69195ae3e2eeece15fc02d367af`, including #871.
This document covers admission/connection cancellation and its owned resources.
It does not redefine retry/deadline/ACL, screen capture, DSP or background policy.
The first packet adds preservation tests; the second migrates the Web owner.
Flutter production migration and whole-pilot acceptance remain pending.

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

Flutter still exposes
phase/channel setters through AppVoiceControlsAccess and mutable admission/Room/
lease/recovery fields on VoiceState/mixins. The migration must close these writes;
the Web packet does not claim that Flutter already migrated.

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

The remaining pilot acceptance includes successor-vs-old completion/cleanup,
controlled recovery cancellation, private writers and source-bound real-stack/
native runs. Existing recovery, ACL, PTT/deafen and screen regressions remain
binding; the shared sequences do not replace them.

## Integration boundary

At intake #785 has uncommitted Flutter reconnect fencing/SDK changes in another
worktree. Only the baseline tests and then Web owner are independent packets.
Before changing Flutter ownership, read the accepted #785 result and repeat its
reconnect tests. Do not copy or overwrite its uncommitted state.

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
