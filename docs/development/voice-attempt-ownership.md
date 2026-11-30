# Voice attempt ownership — #876

Baseline: master `d6ef0044b8c8b69195ae3e2eeece15fc02d367af`, including #871.
This document covers admission/connection cancellation and its owned resources.
It does not redefine retry/deadline/ACL, screen capture, DSP or background policy.
The ownership migration is pending; the first packet adds preservation tests.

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

Web currently exports writable phase/active refs through Pinia. Flutter exposes
phase/channel setters through AppVoiceControlsAccess and mutable admission/Room/
lease/recovery fields on VoiceState/mixins. The migration must close these writes;
this baseline packet does not claim that it already did.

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
connect, repeated Leave and exact-lease KICK during connect. They assert room
creation/publication, final connection state and cleanup of a late candidate.
Promises/completers control completion order. There is no wall-clock race delay.

The remaining pilot acceptance includes successor-vs-old completion/cleanup,
controlled recovery cancellation, private writers and source-bound real-stack/
native runs. Existing recovery, ACL, PTT/deafen and screen regressions remain
binding; these eight added sequences do not replace them.

## Integration boundary

At intake #785 has uncommitted Flutter reconnect fencing/SDK changes in another
worktree. Only the baseline tests and then Web owner are independent packets.
Before changing Flutter ownership, read the accepted #785 result and repeat its
reconnect tests. Do not copy or overwrite its uncommitted state.

#648 retains long-outage/deployment acceptance; #785 retains background and
physical audio; #689 retains realtime cutover. Closing this structural pilot
cannot close those tasks or attest an installed release.
