# Issue648 current-client restart acceptance — 2026-12-03

Local acceptance complete: Web and all six native cases PASS. Current runtime-code Contracts PASS. Exact-head hosted CI and reviewed merge remain delivery gates; parent issue is not closed by this local evidence.
Application baseline: `ca9c701b216b9f44aae1fc5a6baa948ca4283c25`, with accepted #876 and later reconnect fixes. This packet changes owned QA selection/result validation, integration assertions and documentation only; Web/Flutter/backend application sources remain unchanged.

## Web — full real-duration acceptance

Command: `python -m tools.qa.voice_recovery.run` against an owned disposable API/PostgreSQL/LiveKit stack. Two independent Chromium contexts/accounts, actual synthetic RTP/decoded audio and original-channel/PTT checks. Captured application source is pristine master; diagnostic instrumentation is separately identified below.

| Fault | Measured seconds | Result |
| --- | ---: | --- |
| api-120 | 120 | PASS |
| sfu-120 | 120.001 | PASS |
| api+sfu-300 | 300.001 | PASS |
| api+sfu-900 | 900.002 | PASS |

Lost successful response replay: same recovery intent and lease, transfer=false. Delayed committed response cancellation: HTTP204 + explicit ACK, one acquisition, twenty seconds with no late peer/media. Both PASS. Source stability PASS before/after; owned resources removed.

Source identity: `ca9c701b216b9f44aae1fc5a6baa948ca4283c25 worktree-sha256=af5570f5a1810b7af78caf4bc70a660f0df51e42baf91d4de5b2328de0e83dfc`.
Built index SHA256: `2ba4a5dbdccaca00b73858f8048e28e10770e8b45e46cc6018ee42d52f8649c2`.
Original runtime receipt SHA256: `00daa7945c96dd26f4c497cc5932deecdbcba81a697ca322b1dc32bbff941e3e`.

The first unchanged-master run failed during setup with `Failed to fetch`, before faults began. Root cause remains unconfirmed; original FAIL/capture/source-stability/cleanup receipts are retained. The successful diagnostic repeat adds only fixed endpoint/status/transport categories; it does not retry credential/registration mutations or change test assertions. Its ignored preload SHA256 is `1d897e0dc0e1110d422e7c075230a468fb61b90855d81d82148a4ba1cc800a11`; it is not misattributed to the tracked application tree.

All nine source-sized captures were inspected. Recovery/cancel remain visible; restored SFU/combined states show two named fixture participants and readable controls, and final cancellation leaves only the peer with explicit join controls. The immediate API-only restored capture still shows maintenance/chat/roster recovery: this is media restoration proof, not stable app-socket/roster acceptance. No golden baseline was approved.

## Native — distinct owned fault/result contract

The existing default combined120-second test is retained. The runner now selects `--outage api|sfu|both` and rejects a PASS for another case, insufficient actual duration/stability, missing channel/listener/cancel invariants or invented microphone/audibility proof. API-only monitors exact connected Room/lease continuity; SFU/combined require fresh lease/Room and stable populated same-channel recovery. Explicit Leave must not rejoin.

Five focused new validation tests were RED before the new acceptance capability; all12 current harness/source/control tests PASS. Original seven source/control tests passed before changes. Current Web recovery units:102 PASS/24 files. Current Flutter recovery/scope/revocation units:112 PASS. Changed native test and driver analyzer: no issues. A pre-existing driver brace info was fixed without changing control flow; original log is retained.

Windows debug build from current source PASS. Dedicated Android AVD is BOOHTACORD_QA_R1_1121, API35 x86_64; USB awake/screen-timeout settings were read, not modified. No physical device was attached at intake. Actual native-input alignment:3486 files, digest `6521f26418a1711bb2eb29a1aa74eafa9218514434e4a4fc0145233290716389`. Before/after source alignment, source stability and owned resource cleanup PASS in all six cases.

| Platform | Fault | Actual seconds | Same Room pair | New primary lease | Result |
| --- | --- | ---: | --- | --- | --- |
| windows | both | 120 | False | True | PASS |
| windows | api | 120 | True | False | PASS |
| windows | sfu | 120 | False | True | PASS |
| android | both | 120 | False | True | PASS |
| android | api | 120 | True | False | PASS |
| android | sfu | 120 | False | True | PASS |

Every case preserved the original channel and listener/mute intent, waited ten seconds with a fresh populated pair and ten seconds after Leave without late rejoin. API-only checked both exact connected Rooms and the primary lease every second throughout the outage. SFU/combined checked that the original Room pair was not retained and the primary lease changed. These assertions are not overstated as independently measuring both peer lease identities.

Runtime harness SHA256 (unchanged across all six cases):

- tools/qa/voice_recovery/native.py: 3b96844d22bf547443792bff2086c9b11a94f6fa035c718086db1efce9b71afa
- tools/qa/voice_recovery/native_plan.py: bc9514d58745736551d084fad682a1c61676011ed9df76b68dd3e09e3a223023
- clients/flutter/integration_test/issue648_recovery_test.dart: 6708040ad6fe9490b6e60fb2c91df14d963e68dabdea2332acfc834b12f40ec3
- clients/flutter/test_driver/issue648_recovery.dart: 1d89ab853d4aca561f10bb28baa7d707b5d6ac2b9e75613ddc0c17b85a53335a

Exact per-case test build SHA256:

- windows/both: exe `2c693be94ba3d1f74ca2253276aca333c29f2264d7b06cdfebba4a2afd72869d`; kernel `55e2eef48397886200120dd6a52a688cacc32c59324e0191fddb6e231bf2244e`
- windows/api: exe `2c693be94ba3d1f74ca2253276aca333c29f2264d7b06cdfebba4a2afd72869d`; kernel `2a58d4a4f83fe27619c4869d6c037acecc45777b0c363ab719f0b954bdd19bf1`
- windows/sfu: exe `2c693be94ba3d1f74ca2253276aca333c29f2264d7b06cdfebba4a2afd72869d`; kernel `aa9308d73107fbf055c45dc6b524dd0ac31f0c46ca41e10777c1b71545c96d1f`
- android/both: apk `ccc12ad852e351307b3a8715b8c983caae00cc9a63104df106602205233b4304`
- android/api: apk `dd5fec9fba2d68534b0e76d1c0294cc1e207e0a102b3450b25cab06eb9fa51be`
- android/sfu: apk `4b64afbe51268f1c239a1b608d0d4af87b953ce4aae70d989bab71f1ab8fafc4`

All thirty native captures inspected at their source sizes: Windows1898x1024 and Android1080x2400. Recovery/cancel remain readable, restored states show the original channel/two named fixture peers and listener controls; Leave shows only the peer. API-only truthfully retains connected voice while maintenance/chat/roster are unavailable, then restores populated app state. The Android drawer covers the main stage, so that capture does not prove stage rendering or physical audio. No screenshot baseline was changed.
Two independent authenticated native controllers share the test process and memory cookie/preferences adapters. They are real LiveKit listener Rooms, not independent-device microphone/audibility proof. Original assertions and ownership/ACL/media policy are retained.

A private queue initially stopped before native launch on a port-bind probe after Web cleanup. Fresh listener/probe readback found ports free; the queue now uses the existing project-owned SO_REUSEADDR-aware availability check. No foreign service was stopped; original initial queue failure is preserved and is not a product failure.

## Public production read-only observation

HTTPS public health returned status=ok. Public Web release receipt source is `bc588a647d804af1758bb03c84df900d337fdac7`, version `1.0.56`; Git ancestry contains #648/#876. Product source under clients/web/src, clients/flutter/lib/packages and backend is identical between that revision and this baseline. This verifies public Web delivery ancestry and health only, not a production restart, API source identity, actual rejoin, rollback or deployed recovery telemetry.

## Remaining gate boundaries

Native Contracts on the current runtime code: PASS (1997 Python tests,28 existing conditional skips, plus workflow/contracts/spec/generator/SBOM checks). Product-map/source review/traceability PASS. Final current-source hosted CI/merge pending. No product recovery defect has been established by the completed checks so far; a new runtime failure must be localized before changing application code. Parent #648 remains open unless its complete applicable acceptance passes. Physical Android, human speech/audibility, Apple runtime/installed-release and real-server rejoin/rollback/deployed telemetry are not inferred from emulator, synthetic audio, CI or public health. No production fault or server deployment is performed by this packet.

## CI follow-up: decoded receiver silence

Initial PR892 run47205053288 failed the separate Firefox RNNoise peer mute assertion: decoded peaks `[0.000122,0.000031,0]` against the existing `<0.0001` threshold. An unchanged-master local ten-repeat diagnostic reproduced the same first-case failure (one FAIL,nine PASS); no retry turned that run green. Separate instrumentation confirmed the derived track disabled and its local output zero, while decoded remote PCM briefly decayed. Exact codec/host scheduling causality is not claimed.

The fixture previously assumed that a300ms wall-clock sleep had drained transport/decoder state, then sampled350ms. Replace that assumption with a bounded observation: within1000ms of resetting the post-mute meter, require three consecutive actual received100ms PCM windows below the **unchanged** peak threshold. Preserve preceding settling windows; reject missing/short/nonfinite data and a loud window queued after quieter windows. The derived track must be disabled and active remote audio must have been observed first. A real unmuted-peer negative control must fail this gate; no oscillator/source shutdown substitutes for mute. This changes only the test's transport-settling oracle, not the application mute behavior or an agreed product latency guarantee.

Focused negative unit tests were RED before the helper; a separate queued-loud-window regression also failed the initial helper before correction. Final nine unit cases PASS. Owning Firefox suite6 + original required peer repetitions5, Chromium suite6, and three separate Firefox processes each testing normal mute plus unmuted failure (6 cases) all PASS:23 browser cases total. No test retry or threshold change. Before final execution, the owning pinned asset builder restored the legacy fixture asset missing from the preliminary standalone environment; final logs contain no missing-asset server errors.

Final runtime code passed native Contracts again:1997 Python tests with28 existing conditional skips and remaining checks. The original source-aligned #648 Web/native runtime harness and all application code remain unchanged by this follow-up. Exact final hosted CI/merge are delivery gates; the initial CI FAIL remains part of the history.

## CI follow-up: ambiguous dependency-peer failure

Run47209003478 passed the repaired Firefox/Web gate and the separate source-rebuild audio workflow47209003166. Its WS/session profile failed operation3, dependency media stage: nine completed cases, last=`media-connected`, `AssertionError` at media.py:42, owned cleanup=true. That line combined disconnect, connect and waiting for presence, so the public report cannot distinguish them. Original failed artifact is retained (SHA256 `53dee70fa4870a42eb57101bdd24a74c75fba3464e6bf823157d3b9ec4849fb8`).

The entire unchanged-master dependency-outage controller then passed locally, including all20 cases, three load repeats, source stability and owned cleanup (274.595s). This does not establish a root cause or turn the original FAIL into a confirmed flake. Separate the three peer operations into distinct source frames, retaining exact calls/order, credentials, assertions, polling and deadlines. No reconnect retry or readiness relaxation is added.

Focused owned media controller after that diagnostic edit: all6 cases PASS, source stability/owned cleanup PASS; API SHA256 `e3f8e8d20440b7dd8a0867e4f3f501a600c90b9fd97d7a00fb6eb4e0e70e2efa`. Native Contracts passed again with1997 Python tests/28 existing conditional skips and remaining checks. This focused repeat is not the whole hosted WS/session profile. Final exact-head CI remains required; do not claim that this diagnostic edit fixes the unexplained runtime failure.
