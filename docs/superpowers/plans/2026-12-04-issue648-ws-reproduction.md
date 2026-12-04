# Issue648 WS/session causal reproduction plan

**Goal:** reproduce the retained dependency-media failure, demonstrate its cause, fix the responsible owner, and merge only after exact-source CI passes.

**Architecture:** execute the original dependency media controller against owned API/PostgreSQL/Redis/LiveKit. Observe only fixed operation/status/count categories. Compare ordinary scheduling and bounded delays while the owned dependency is paused. Preserve original calls, assertions, polling and deadlines; production is excluded.

**Tech stack:** Python3.12.15, Go1.26.4, pinned Node24.18.0/Playwright Chromium, owned Docker fixtures.

Execution is inline in this chat; no agent delegation or approval handoff is needed.

## Diagnostic packet
- [x] Read current requirements, #874, native manifests, exact failure artifact and current media/Peer chain; preserve previous checkouts.
- [x] Run six bounded fresh-fixture trials, stopping at first actual original-controller failure. Delay schedule:0/0/5/10/20/0 seconds inside Redis pause. Delay is separately identified private diagnostic instrumentation, never a weakened assertion.
- [x] Store actual operation, HTTP status, participant count, exact source frame, controller rows, source stability, harness identity and owned cleanup. Never store credentials, IDs, response bodies, SDP or exception messages.
- [x] On failure, isolate disconnect, credential, SDK connect and final presence separately; perform a causal intervention that changes only the identified trigger. A passing repeat alone cannot establish cause.

Command:
```sh
bash /mnt/q/Codex/issue648-ws-repro-20261204/.out/bootstrap-diagnostic.sh
```
The private driver invokes `media.run(root, stack, driver, channels, rows)` unchanged and writes `.out/diagnostic-results/` per-trial receipts. A top-level FAIL is retained, not retried until green.

## Fix and delivery packet
- [x] Choose the responsible owner from the failing frame and captured state before editing application or QA behavior. Add a focused regression reproducing that causal ordering; retain its RED result and the original real-stack failure.
- [x] Implement the minimal owner correction; rerun the specific failing real-media trigger, its negative control and the complete dependency-outage controller. Keep all six media and twenty full-matrix cases, three load repeats and original limits.
- [ ] Run native Contracts and reviewed preflight on the final code; stage exact source/test/evidence companions. Create a ready PR, wait for every selected exact-head CI gate, verify tested/merged trees and merge.
- [ ] Update #648 with root-cause evidence and remaining platform/release gates. Verify that only this merge's automatic server producer is cancelled and production install is skipped.

## Observed owner and bounded correction

Six unchanged media runs passed, then repeated real Room replacement reproduced
signal failures. A controlled registry timestamp intervention proved stale SFU
heartbeat -> real WebSocket500 despite validate200 -> fresh timestamp/same JWT
and lease PASS. The responsible boundary is the QA controller's one-shot
post-pause admission assumption, not a demonstrated application recovery defect.
Existing process-restart recovery was broad; it now fails closed except for
confirmed typed transient handshake5xx, retaining the existing4/25 bound.
Candidate causal recovery2 attempts/1.114s, invalid-signature401 once, and80
real cycles PASS. See the [evidence record](../../../evidence/voice/issue648-ws-session-2026-12-04.md)
for source identity, original failures, controls and remaining delivery checks.

## CI producer correction packet

First hosted run passed24 component/runtime jobs, then strict ci-required rejected
uncertain component routing paired with only one actual profile. Preserve that
failure. Add producer RED tests for the two real QA leaves, expand uncertain
component selection to the existing complete risk fallback, retain the final
gate/maps unchanged, run focused/native checks and request fresh exact-head CI.
