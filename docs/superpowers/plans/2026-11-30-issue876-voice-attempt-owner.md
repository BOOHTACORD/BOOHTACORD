# Voice attempt ownership — #876 implementation plan

**Goal:** one owner per client for admission/connection/recovery attempt state,
with command-only writes and no change to retry, ACL, microphone or screen policy.

**Architecture:** retain Vue/Pinia + VoiceSession and Flutter VoiceController.
Keep platform/API/media adapters; protect the pilot's state/resources behind
one owner and expose read-only views. The existing recovery loop uses the same
attempt identity. Preserve original tests and baseline before structural edits.

**Tech stack:** pinned TypeScript/Vitest, Dart/Flutter, existing real-stack/native
QA runners and CI. Execute sequentially in this chat; no agent delegation.

## Baseline and integration boundary

- [x] Isolated worktree from master `d6ef0044b8c8b69195ae3e2eeece15fc02d367af`.
  PR #871 is merged; #873/#874 completed. No open PR at intake.
- [x] Inspect state owners, admission, cancellation, recovery, cleanup and consumers.
  Existing #785 work in another worktree changes Flutter reconnect callbacks;
  preserve it and use its accepted result before editing that owner.
- [x] Run original Web connection/admission/disconnect and Flutter voice-scope,
  recovery/revocation regressions; record exact commands, counts and limitations.
- [x] Add `tools/qa/voice_attempt/corpus.json` and native TS/Dart adapters under
  `clients/web/src/voice/attempt_owner/` and `clients/flutter/test/voice_scope/`.
  Drive actual controllers with deferred HTTP/SDK ports, not a second model.
  Assert snapshots and owned release/disconnect/publication effects at checkpoints.
  Run the same corpus before and after each ownership migration.
- [x] Cover pending credential/connect cancellation, logout/account scope,
  stale completion after successor, duplicate teardown, exact revocation,
  recovery cancellation and listener-only/microphone restrictions. Retain all
  existing tests for PTT/deafen/screen policy and WS/media independence.
- [x] Document command/event/state/resource ownership in
  `docs/development/voice-attempt-ownership.md`, including the before/after route.

## Web owner (separate small PR after baseline corpus)

- [x] Introduce the connection owner in `clients/web/src/voice/attempt_owner/`;
  keep `connection_state/store.ts` as composition/public view. Move the coupled
  join/leave/revocation/lifecycle implementation with its existing guards into
  the owner; retain consumed entrypoints until callers/tests are migrated.
- [x] Expose commands and shallow read-only state/active/recovery views. Do not
  deep-proxy SDK Room objects. Media controls report their phase transition to
  the owner rather than writing phase. Keep independent media operations separate.
- [x] Preserve the exact admitted lease, terminal/session generation, admission
  single-flight, recovery intent, origin lock, timer and cleanup ownership.
- [x] Run corpus, original voice suites, full Web tests/typecheck/build, native
  Contracts and registered real-stack voice acceptance. Review selected captures.

## Flutter owner (after accepted #785 integration; separate small PR)

- [x] Re-read latest master and #785 state before this packet; baseline any newly
  accepted reconnect fencing tests. Do not copy uncommitted changes from its tree.
- [x] Introduce an owner for phase/channel, admitted/pending Room, lease,
  operation revision, admission flag and recovery state/timer. Replace external
  writes with admission/connected/close/recovery/cancel commands; getters delegate
  to its read-only view. Keep existing side-effect ordering and notifications.
- [x] Remove phase/channel setters from `app/media_access/voice_controls.dart`.
  Migrate test fixture setup through explicit command/adapter setup while keeping
  original scenario assertions. Audit every remaining writer and reverse consumer.
- [x] Commands fence session scope + attempt/recovery identity. Late completion
  cleans only its captured Room/lease/listeners; duplicate cleanup is idempotent.
- [x] Run corpus and original Dart/native regressions, analyzer/build, registered
  real-stack targets on available Windows/Android runtime. Keep physical/media
  and installed-release limitations distinct from emulator/synthetic proof.

## Final boundaries, checks and delivery

- [x] Remove temporary write-through compatibility after both clients migrate;
  update targeted product-map links, feature registry decisions and backlog.
  No new routing/QA framework, retry policy, DSP/SDK/FGS/updater rewrite or telemetry.
- [ ] Review status, exact files/sizes, generators, native Contracts and preflight
  before each commit. Preserve all selectors, mandatory CI and release gates.
- [ ] For each small PR, require green exact-head CI and actual checked merge
  tree; update #876 with completed scope and remaining acceptance.
- [ ] Close #876 only after every pilot acceptance item passes. #648/#689/#785
  remain separate owners of their long-outage, realtime and physical/media gates.

Baseline commands (from a normal Linux checkout with pinned toolchains):

```sh
cd clients/web
npm ci
npm test -- src/voice/connection_state src/voice/room_admission src/voice/disconnect_notice
cd ../flutter
flutter pub get
flutter test test/voice_scope test/voice_connection_recovery_test.dart test/voice_disconnect_race_test.dart test/voice_lease_revocation_test.dart
```

Use controlled completers/fake time for races; a pure structural packet retains
its GREEN baseline. A discovered behavioral defect gets its own RED regression
and explicit fix packet. CI, emulators and screenshots never attest audibility.


Web implementation checkpoint: accepted #785 master is
`74f9361b3434ac054875ecd6e8cd997669c7191e`. Shared data includes 10 admission cases,
two successor interleavings and two recovery cancellations. Two additional Web
cases control late SDK disconnect and pending Leave. Current focused/full proof
is in the Web packet evidence; final current-source runtime and hosted CI remain
required before merge. Native implementation exists separately and is not included
in this Web packet's completion claim.

Web final local checkpoint: all nine covered registered features completed with
29/29 stages PASS and zero skips on the frozen 74f9361-based owner candidate.
Critical source-sized voice/idle before/after captures and twelve real-stack
captures were reviewed; known baseline fixture anomalies remain unapproved.
Hosted CI/merge and the Flutter packet remain separate delivery steps.

Flutter integration checkpoint: #884 merged as
`74f9361b3434ac054875ecd6e8cd997669c7191e`; its tree equals inspected/tested
`01b90ed519fd1ce20cebc771d115cf27e7b0cde1` (47f49d3fb8bc4338283333480dc263035ea9bb87).
The branch fast-forward preserved all local owner changes. Windows native
roster/session smoke and Android real-SFU listener/app-socket recovery and deafen
passed with exact current production/integration bytes. Source-sized Android
captures were inspected. Full current CI, Web integration and final delivery
remain open; broader physical/Apple/release acceptance is separate.

Final local Flutter checkpoint: 117 focused / 2123 full PASS with three original
conditional skips; analyzer exits 0. Fourteen original native drivers exit 0
(12 PASS + 2 PASS_SCOPED transport/FGS). Final screenshots reviewed. Production
Dart source remains byte-identical through integration with Web head 4a2e6a7d.
Web and Flutter hosted CI/merge remain separate pending gates.
