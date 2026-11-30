# #876 — preservation baseline

Source: master `d6ef0044b8c8b69195ae3e2eeece15fc02d367af` (includes #871).
Packet: shared tests and ownership inventory; production implementations unchanged.
See [inventory](../../docs/development/voice-attempt-ownership.md) and
[plan](../../docs/superpowers/plans/2026-11-30-issue876-voice-attempt-owner.md).

## Original regressions

- Web, Node 24.18.0 / Vitest 5.0.1 in a normal Linux checkout: 76 tests PASS.
  Command: `npm test -- src/voice/connection_state src/voice/room_admission
  src/voice/disconnect_notice src/voice/voice_session.spec.ts
  src/voice/voice_connection_leave.spec.ts` from clients/web.
- Flutter 3.47.7 / Dart 3.13.5, Windows SDK pointed at this exact worktree:
  83 tests PASS, no skips. Command: `flutter test --no-pub --reporter expanded
  test/voice_scope test/voice_connection_recovery_test.dart
  test/voice_connection_recovery_release_test.dart
  test/voice_connection_recovery_transfer_test.dart
  test/voice_disconnect_race_test.dart test/voice_lease_revocation_test.dart
  test/voice_lease_identity_test.dart test/voice_recovery_intent_lifecycle_test.dart`.

A first Flutter setup used an old fixed-checkout bridge. It was stopped and its
output is excluded. The accepted Windows run names this worktree in every test
path. No obsolete bridge is used for this task's Flutter proof.

## Shared sequences on unchanged runtime

Eight corpus cases PASS in each adapter. Listener-only and server microphone
restriction both reach a real controller's ready state without publication.
Deferred credential/connect completions after Leave/logout produce no active
Room; a candidate already created is disconnected. Repeated Leave remains
cancelled; exact KICK retains the terminal reason and prevents publication.

Initial Flutter corpus result: six cancellations passed, two ready paths failed
because the fixture lacked the `boohtacord/audio_devices` method-channel port.
Adding that synthetic adapter dependency made all eight pass; production code
was not changed to hide a failure. The original assertions remain unchanged.

This is a GREEN preservation baseline, not a new product fix or full acceptance.
Private writers, stale successor/recovery scenarios, native real-stack runs and
the ownership implementation remain pending. Hardware audio, physical devices,
installed releases and deployment are not attested by these tests.

## Baseline packet verification

- Full Web suite: 627 files / 2171 tests PASS, no skips. Typecheck and production
  build PASS with `VITE_PUBLIC_ORIGIN=https://localhost:4910 npm run build`.
- Flutter corpus analyzer: PASS, no issues. The original 83 tests and the added
  eight sequences pass on Windows; Apple/Android runtime is not inferred.
- Full native Contracts on Linux: exit 0, 1981 Python tests with 28 pre-existing
  conditional skips. These are tooling tests, not physical media acceptance.
- Registry parity, catalog history/entrypoint mapping, generation, traceability
  and links checked with native tools. The new ownership row stays PLANNED;
  missing runtime evidence stays NOT_RUN/NOT_VERIFIED.

After adding the explicit catalog feature, one Contracts rerun failed because
the voice-slice test enumerated only the prior six IDs. Its exact expected set
now includes this feature and its component; all prior assertions remain. The
new row is additionally asserted PLANNED/NOT_STARTED with runtime NOT_RUN.
That failure is not discarded or labelled an infrastructure flake.

Reviewed preflight and exact-head hosted CI remain required before merging this
baseline packet. Final run/merge receipts belong in the PR and #876; the runtime
ownership implementation is still pending.
