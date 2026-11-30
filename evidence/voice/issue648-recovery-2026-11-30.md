# Issue 648: long voice recovery, 2026-11-30

Base: `8af1adcf658cbdc1944787cded84608738c6e696`. Target: Web and shared
Flutter admission/recovery, with the existing server authorization contract.
This records isolated acceptance; it does not certify production or all devices.

## Confirmed defects and changes

- Abort alone did not bound an unresponsive transport. Acquire, credential and
  release now have five-second request deadlines, including promise settlement.
- A failed fresh admission could lose the exact lease requiring cleanup. Retry
  retains that lease and releases it before requesting another.
- Lost successful HTTP responses are reconciled through a UUID recovery intent
  scoped to the authenticated account/session/channel. Replays return the same
  active lease. Cancellation creates a durable tombstone before a delayed acquire.
- Cancellation and acquisition share the account lock. Replay checks live
  session, channel and timeout authorization; automatic attempts never transfer.
- Unrelated historical Web lease events previously terminated the recovery loop
  before revocation validation. Four focused tests reproduced the defect before
  the fix; the loop now terminates only for an accepted revocation.
- Pending recovery keeps its cancel control visible. Generation/account fences,
  listener/mute/PTT/deafen behavior and no automatic screen sharing are retained.
- Bounded lifecycle telemetry contains event/reason/attempt/duration/delay, without
  account/channel/session identifiers, credentials, message text or media.

## Native checks

| Check | Observed result |
| --- | --- |
| Go full suite with an owned PostgreSQL 17.6 | PASS: 2195 tests, zero failures/skips |
| Web full Vitest suite | PASS: 626 files, 2163 tests |
| Flutter full suite, pinned SDK 3.47.7 / Dart 3.13.5 | PASS: 2093; 3 existing guarded skips |
| `python -m tools.ci.native.contracts` | PASS, including OpenAPI, workflows, source manifests and generators |
| Focused stale lease event regression | Four RED cases before fix, four GREEN after fix |
| Backend intent integration | PASS: replay, parallel acquire/cancel, wrong account/session/channel |

Flutter skips are the opt-in native telemetry relay/Tempo test and two
macOS-only updater cases. They are not runtime acceptance for those features.
No dependency lock or audio engine/media routing change is included.

## Real-duration Web matrix

Command: `python -m tools.qa.voice_recovery.run`.
Owned API, PostgreSQL and LiveKit; independent Chromium contexts/accounts;
synthetic microphone input, receiving RTP counters and decoded RMS checks.

| Outage | Actual seconds | Result |
| --- | ---: | --- |
| API | 120.001 | PASS |
| SFU | 120.000 | PASS |
| API + SFU | 300.000 | PASS |
| API + SFU | 900.002 | PASS |

Run: `recovery-matrix-20261130`; stable source fingerprint
`1dfc2e44cc122183f6d54cd186af1283d3491beff582dc2f9a104e211a6053ca`.
Built index SHA256: `36499018a4509f1d1648d82a06146d5c266d38ffe5c44afd84b53426fbcee7e2`.
The matrix precedes the final unrelated-event handler fix; it is not represented
as a full matrix on the final snapshot. Final focused smoke is recorded below.

Both clients returned to the original channel automatically. After SFU loss,
held PTT did not reopen the microphone until a fresh press; received audio then
resumed. A lost 201 reply replayed the same intent/lease with transfer=false.
Cancellation of a held successful reply returned 204 plus the explicit ACK,
one acquisition, and no late peer/media construction over twenty seconds.
All nine captures were reviewed at source resolution. Recovery/cancel controls
were visible; the final fifteen-minute restored view showed both participants.
Some earlier immediate restored captures still showed transient roster or
maintenance refresh, so these are not stable roster acceptance by themselves.

## Final source and native paired acceptance

Windows run `windows-stable-20261130`: PASS. Both API and SFU stopped for 120
real seconds; both actual LiveKit rooms reconnected with one remote participant,
fresh WebSocket roster of two, original channel and listener mode, continuously
for ten seconds. A new lease was issued. Leave stayed disconnected for ten more
seconds. All five source-resolution captures were reviewed: recovering state,
two named participant cards after restoration, and only the peer after Leave.
Source fingerprint `fa6057020be3e49e8ef2a26a00d3161e8a84ab48383b89dedc8303850fa86a12`;
3442 native inputs matched the Windows bridge before/after, digest
`25200da853315413c13a0a1764c5759b8820083082d3c82268a1065150d03a8e`.

Android run `android-stable-20261130`: PASS on the dedicated x64 emulator.
The same 120-second API/SFU outage, ten-second paired room/roster stability,
fresh lease, listener mode and no late rejoin passed. Source and 3442-input
native bridge digests match the Windows run above, unchanged before/after.
All five captures were reviewed at source resolution: the open mobile drawer
shows recovery and then both named participants; Leave leaves only the peer.
The drawer intentionally covers most of the stage; it is not a full stage review.

Final Web command: `python -m tools.qa.voice_recovery.run --smoke`.
Run `final-smoke-20261130`: PASS; SFU unavailable for 120.001 seconds,
automatic restoration, fresh-key PTT with actual decoded synthetic audio,
same-intent/same-lease replay of a lost 201, and acknowledged delayed-response
cancellation with no late media over twenty seconds. All four captures reviewed:
PTT assignment, pending cancel control, restored two participants, and only the
peer after cancellation. Source stable before/after:
`b8cede168d415e96726d29bb10cbdb47b308df70d82a623108143b66a38b1c96`.
Built index SHA256 `7520aef117b1537bacb04ebe3b7c27384d701424fea9c6aaeaa0334b351e7438`.
All 117 changed/ported backend and client source/test inputs match the delivery
worktree (text newlines normalized), digest
`032cc1554d85a7b95ea5739ed685297243bef8d95f7d2099a259313037c08b72`.
Later documentation/parity evidence additions do not change these tested inputs.
Every owned runtime resource was removed; private run logs remain ignored.

The native fixture uses two independently authenticated controllers in the same
installed integration-test process, test-only memory cookie/preferences storage,
and listener rooms. This proves transport/admission recovery, not cross-device
microphone delivery or human audibility. Windows/WSL loopback ICE initially
failed; the owned SFU fixture now accepts a verified local private IPv4 media
interface. Only media ports change; HTTP/management remain loopback. Product
ICE/network configuration was not changed. No foreign containers were stopped.

## Broad checks and retained failures

Local-feature run `20261130-155756`: 34/36 stages PASS, including all selected
browser component suites, full Web units/build and the opt-in real screen
baseline. Two real-stack starts failed because shared QA ports were occupied.
The earlier run's dynamic module failures remain retained; optional Linux
network isolation and per-checkout Vite cache made component reruns pass.

Critical real-stack reruns at 1440 and 393 pixels: PASS, using fresh owned
stacks and unchanged assertions. Both include actual API/SFU faults, maintenance,
received synthetic media, protected bursts, session revoke and retained history.
Reports: `realstack-diagnostic-20261130/{1440,393}/report.json`; all owned
resources removed. An earlier 1440 run found zero session revoke buttons.
A bounded HTTP-status/screenshot diagnostic was added; the next 393 and 1440
runs passed without a product or assertion change. Its root cause remains
unconfirmed and the original failure is retained as intermittent QA behavior.
Standalone PTT harness failed its desktop focus-loss stage locally; it did not
reach recovery. The dedicated outage matrix does independently verify fresh-key
PTT and actual received synthetic media. These results are not interchangeable.
No screenshot baseline was updated. The broad set of 851 captures has not been
claimed as fully visually reviewed; review is limited to the named recovery runs.

## Rollout, compatibility and remaining gates

Apply additive migration 0069 with the server before distributing new clients.
Existing acquire/release calls remain compatible. Old servers do not acknowledge
intent cancellation; clients stop that cancellation retry on unsupported ACK.
Rollback may run the previous server/client against the additive schema; do not
drop the intent table during rollback. No production rollout/rollback was run.

Physical Android, physical microphone/audibility, macOS/iOS, actual production
restart/smoke and deployed telemetry/dashboard validation: NOT_RUN. Emulator
acceptance is explicitly separate. The entire issue cannot be closed from this
record or a green PR alone. CI results and PR delivery must be added to #648.

CI correction: the first PR run rejected 35 newly unmapped runtime paths.
Explicit recovery/admission/telemetry component paths and feature dependencies
were added without classifying the pre-existing unmapped baseline. The voice
pilot loader now reads all voice catalog slices; its existing real-catalog test
failed before this loader fix and passed afterward. Generated views are rebuilt
with the owning generator. The upload-proxy artifact error was secondary to the
earlier Contracts stop; no upload condition or gate was weakened.

Final CI triage: Contracts passed after the catalog correction. Flutter's unit
execution reached analysis, which rejected seven internal LiveKit API references
in the new test-only observer. It now observes public Room state; targeted native
analysis reports zero issues, with no warning suppression or product change.
Native recovery acceptance is repeated with that final public-state observer.

The hosted ws-session profile passed its native and WS operations, then failed
operation 3 (dependency-outage) with a generic ValueError and no retained phase.
A separate unchanged local 20-case dependency matrix passed in 266.684 seconds,
including three original 40-second fanout profiles, privacy and owned cleanup.
Its root cause is still unconfirmed. Five focused diagnostic/privacy tests now
protect source-bound failure phase, code location and completed-case count;
private logs, exception messages, credentials and arbitrary fields are excluded.
The required hosted scenario must pass again; a local pass does not replace it.

Final native repeats: `windows-delivery-20261130` and
`android-delivery-20261130` both PASS with the public-state observer. Each
includes 120 real seconds of API/SFU outage, ten seconds of stable paired rooms
and fresh roster, new lease/original channel/listener checks and no late rejoin.
Both source fingerprints remained
`071072fde992c91c9efb6be90ea90f59ab36046d9f279f56f5833d1f5b9bc5c9`.
3442 native inputs matched the actual Windows SDK bridge before/after; digest
`41332ede72ba9a16ec31d1d5ad027ca6823e624be1fbfff3b3a4fc9010fc4a27`.
All ten final captures were reviewed at source resolution: restoring state,
two participants afterward, and only the remaining peer following Leave.
Product Web/Go/Flutter library inputs are unchanged from the earlier runtime
snapshots; subsequent changes affect catalog and QA/test diagnostics only.
The dedicated emulator and owned stack resources were removed after acceptance.
