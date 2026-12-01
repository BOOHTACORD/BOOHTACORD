# #876 Flutter attempt owner — implementation evidence

Status: implementation, controlled regressions and bounded native runtime PASS; exact-head CI/merge PENDING.
Source: branch codex/issue876-flutter-attempt-owner, starting runtime ef479b665cd24dd364ab6d65221be790135a138c, fast-forwarded baseline 01b90ed519fd1ce20cebc771d115cf27e7b0cde1. Accepted master is now 74f9361b3434ac054875ecd6e8cd997669c7191e. Its tree 47f49d3fb8bc4338283333480dc263035ea9bb87 equals the inspected 01b90ed51 base. Production changes are currently uncommitted. No release/deployment claim.

## Preservation and regression checkpoints (chronological)

- Direct pinned Windows SDK Flutter 3.47.7 / Dart 3.13.5, correct Q checkout.
- Original focused voice scope/recovery/revocation suite: 80 PASS.
- Public-view privacy tests: 8 RED on original writable fields, then PASS.
- Structural migration plus original tests/shared10: 98 PASS.
- Successor interleavings: both RED for obsolete failure/global screen effects;
  credential case also demonstrated stale microphone permission adoption. Both
  PASS after captured-scope guards. Current controlled tests preserve the new
  Room/lease, denied microphone, new screen and new failure state.
- Dispose lease regression while the session is still current: RED (no release),
  then PASS with captured cleanup. A replaced/disposed authentication scope must
  not send an old lease operation using successor credentials.
- Before final terminal-view encapsulation, full app suite: 2117 PASS, three existing conditional skips. The skipped tests
  are the opt-in actual telemetry relay and two macOS-only updater tests; none
  of this packet's voice scenarios is skipped. Applicable hosted platform gates
  remain mandatory.
- Full standard analyzer: `flutter analyze --no-pub --no-fatal-infos`, exit 0,
  no errors/warnings (109 informational diagnostics across existing app/tests).
- Before final terminal-view encapsulation, focused suite: 106 PASS, including both shared in-flight
  cancellation cases with controlled widget time. No random sleep is the race oracle.
- Fixture text audit: original assertions and non-setup text unchanged in all 31
  affected test libraries/parts; 138 setup assignments migrated, zero production
  consumers of the hidden test capability.

## Runtime and delivery gates

- Windows native roster smoke: PASS (real Windows Flutter runtime; preferences and secure storage are in-memory test ports; media/audibility NOT_RUN). First setup was BLOCKED by other owned
  QA ports. Next build failed before tests while downloading the pinned WebRTC
  SDK; official archive was seeded only after SHA256 matched the existing pin.
  A subsequent build lacked the existing required Velopack SDK; the project
  preparation function downloaded and hash-verified it. The initial failed
  configure had retained Program Files as install prefix; only the owned CMake
  cache was restored to the project default candidate bundle path, then generated
  install paths were checked inside the owned worktree. Original source/pins
  are unchanged; successful smoke used the same candidate source and checkout.
- Android: owned QA AVD BOOHTACORD_QA_648_CANONICAL booted with no snapshots.
  Real-SFU listener/realtime/deafen targets PASS. Listener retained the exact Room
  through application socket replacement. Deafen updated the authenticated
  replicated attribute and v2 roster. No microphone capture/paired audibility
  or physical-device claim is made.
- At this earlier runtime checkpoint, Contracts/preflight, CI and merge were
  pending. Accepted #785 integration is now included; current final results follow.
- No installed-release, iOS/macOS device, physical media or server deployment
  acceptance is inferred from host tests or compilation.

See [ownership/transition description](../../docs/development/voice-attempt-ownership.md)
and [plan](../../docs/superpowers/plans/2026-11-30-issue876-voice-attempt-owner.md).


## Earlier bounded native proof (before final terminal view)

The Windows/Linux bridge was fixed to this task checkout, not a remembered
checkout. All 57 changed production/integration source files matched the built
candidate bytes. The base tree is identified above; changed bytes are retained
in the local source manifest. Artifact hashes observed after the successful runs:

- Windows debug roster executable: `79f8e3b67285efc9fc4e6a5111a3a1c66116a8b90d2ba058dcd11edcb4dc20b4`.
  This is a debug bundle; its Dart kernel is a separate build input; observed kernel_blob.bin SHA256
  `0662f4898acf7c804588a2b94212d004a6d9ebc4c2256b06d55dcb136edcc4c5`.
- Android debug APK for the deafen target:
  `1359eec87f4584203e9be6f212d488b0a2669a66ce0c484c61ab5e9486166b73`.
  The earlier listener target has a separate execution; this later APK hash is
  not attributed to that earlier package.
- Source-sized 1080x2400 listener and deafen captures were visually inspected.
  Channel/participant names are readable, green connected status remains present,
  microphone stays muted for listener-only, deafen is red in dock and roster,
  and the five action controls fit without clipping. There is no pending spinner.

Windows media/SFU on the final release candidate remains a hosted gate; physical
speech/audibility, Apple runtime, installed release and deployment remain NOT_RUN.
The [current source-only network review](../media/livekit-network-flutter-attempt-owner-2026-12-01.json)
updates current implementation hashes while preserving historical records and
all active network/ACL validators; it is not runtime/media proof.

Scope-review clarification: AppState teardown disposes its authentication scope
before the voice owner. The new best-effort dispose release is conditional on a
still-current session; it does not claim an authenticated HTTP release after
whole-AppState/session disposal, nor alter the existing server disconnect/expiry
policy. Captured local Room/listener cleanup still runs. Leave/logout/account
switch are exercised separately through their existing admission/close barriers.

## Final terminal-state encapsulation review

The first candidate still exposed its mutable disconnect tracker (including its
lease binding and generation). A focused public-view test was RED: assigning a
foreign lease succeeded. The owner now keeps that tracker private and exposes a
live read-only VoiceDisconnectView. All 18 terminal commands and the one direct
channel-binding write stay inside the owner library; public property writes and
tracker mutation commands are rejected. Real join/Leave still update the same
held view. The original three test tracker setup calls use the hidden fixture
capability; all assertions/non-fixture text in the original 31 files still match.

New terminal regression 1/1 and expanded focused suite 117 PASS; analyzer exits
0 with no errors/warnings (109 informational diagnostics). Full current app suite: 2123 PASS plus three pre-existing conditional skips (opt-in telemetry relay and two macOS updater cases). No owner/corpus test skipped. Final runtime is recorded below. Earlier native
hashes/results above identify the preceding candidate, not this final private
terminal view. Five additional registered Android targets passed on that prior
candidate before a clean queue boundary stop: default workspace/logout, native
RNNoise SFU, delivery revocation, malformed envelope and silent-socket heartbeat.
Their reports remain preserved; they are not relabelled final-source evidence.
The initial RNNoise attempt stopped before app launch with Flutter's transient
API-null device discovery; ADB/Flutter then confirmed API35 x86_64 supported and
the retry passed. The paired Web setup also initially lacked VITE_PUBLIC_ORIGIN;
setting the owned HTTPS origin fixed preparation without changing product code.


## Final private-owner runtime checkpoint

All 57 changed production Dart files match the normalized frozen runtime manifest.
Original drivers completed 14/14 with exit 0: two Windows targets and twelve
Android targets on API35 x86_64 AOSP emulator BOOHTACORD_QA_648_CANONICAL.
The paired Web peer used the preceding dc442298 Web owner; its later diagnostic
context follow-up is separately tested and does not change peer media behavior.
Windows preferences/secure-storage replacements are reported by the harness;
API, PostgreSQL, WebSocket and SFU are disposable real services.

- windows / `integration_test/issue689_roster_test.dart`: **PASS**, original exit 0.
- windows / `integration_test/startup_retry_test.dart`: **PASS**, original exit 0.
- android / `integration_test/local_qa_test.dart`: **PASS**, original exit 0.
- android / `integration_test/android_noise_sfu_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_delivery_revocation_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_envelope_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_heartbeat_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_listener_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_roster_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue689_topology_history_test.dart`: **PASS**, original exit 0.
- android / `integration_test/issue785_background_listener_pair_test.dart`: **PASS_SCOPED**, original exit 0.
- android / `integration_test/issue785_background_microphone_uplink_test.dart`: **PASS_SCOPED**, original exit 0.
- android / `integration_test/issue786_deafen_test.dart`: **PASS**, original exit 0.
- android / `integration_test/startup_retry_test.dart`: **PASS**, original exit 0.

The private queue's final summary initially rejected PASS_SCOPED despite every
original driver succeeding. This was an analysis-only plain-PASS assumption,
not an app failure; original statuses/results are retained unchanged. Twelve
plain PASS and two PASS_SCOPED are accepted only in their documented pilot scope.

Background listener: same Room, listener phase, no microphone publication;
decoded duration advanced 125.16 seconds during the 120-second background period,
with mediaPlayback FGS present at all five samples and receiver packets/bytes
advancing after resume. Background uplink: same Room/microphone track, microphone
FGS at all five samples, sender packets 13 -> 609 and bytes 3311 -> 50545;
the independent receiver advanced during the measured background interval.
The receiver's final zero counters are after explicit Leave/track removal and
are not used as the in-background delivery oracle. These are transport/FGS
proofs, not intelligibility, acoustic output, physical-device, keyguard, network
handover, iOS or #785 release-gate acceptance.

Final Windows roster bundle exe SHA256:
`79f8e3b67285efc9fc4e6a5111a3a1c66116a8b90d2ba058dcd11edcb4dc20b4`;
Dart kernel SHA256:
`5d836307624dc8e5bd2ca6204469740c9d58ffdb04996501a6862ad8d21c0551`.
Every target's independent APK/kernel receipt is retained with the original
runtime result; representative final APK hashes:
- `integration_test/issue785_background_listener_pair_test.dart`: `8836fc89e160e3af52ad03ecfe780f2ad5b38d255dc1e30bb74503806ca5e819`.
- `integration_test/issue785_background_microphone_uplink_test.dart`: `05e92d7205d5f933fe993f8fd4710ec2300a51832153660c6493f20faa7330bc`.
- `integration_test/issue786_deafen_test.dart`: `391047b1f68f03300d31cf0d09c59b37d0d4f782d0c62971962c3edc5605910b`.

The two final 1080x2400 listener/realtime-recovered and deafen captures were
inspected at source resolution: connected status/channel and participant names
are readable, listener microphone intent stays muted, deafen is red in both dock
and roster, and all five controls fit. No new layout issue or pending spinner.
Hosted exact-head Windows GUI/SFU, final Contracts/preflight and merge remain
required before pilot completion. No release publication/deployment is claimed.

Integrated source check: both Web and Flutter source-review unions, native
Contracts, generators, catalog transition/tests, traceability and reviewed
preflight COMMIT_ALLOWED passed. Web head 4a2e6a7d is integrated for preparation;
its CI/merge and the separate Flutter PR CI/merge are still required.
