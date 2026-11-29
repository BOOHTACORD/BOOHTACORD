# #661 dependency outage acceptance implementation plan

> Execute inline, task by task. The user authorized implementation, tests, green CI and merge; close #661 only after every remaining required row passes.

**Goal:** Complete the finite PostgreSQL/Redis/LiveKit failure and recovery matrix without production faults or weaker assertions.
**Architecture:** Reuse the existing owned WS/session fixture and native socket observer; add a private Redis-backed LiveKit fixture and focused fault scenarios. Preserve active media lifetime, cookies, ACL, quotas, upload streaming and existing public contracts unless a reproduced defect requires a focused correction.
**Tech stack:** pinned Go/PostgreSQL/LiveKit/Redis/Caddy, Python controller and existing Chromium ICE peer.

### 1. Baseline on master b23fe233f

- [x] Reuse `tools/qa/ws_session/fixture.py` through `tools/qa/dependency_outage/fixture.py`; launch only labelled disposable containers and loopback4810/4820/4880/4881/4882.
- [x] Confirm real HTTP during PostgreSQL pause, exact post-auth message lock, Redis pause, SFU pause/restart and recovery. Use native session/roster WS, one ICE/data peer and distinct synthetic users.
- [x] Each negative observation records status/code, elapsed time, no cookie, retry/cache contract, unchanged metadata, bounded counters and cleanup; never report credentials or message contents.
- [x] Reproduce a deterministic phase-cutoff fanout failure class; repeat the unchanged `tools.load.controller.run --accounts 2 --seconds 40 --profile faults`; preserve each original report and investigate any failure.

### 2. Correct proven defects with nearest native regressions

- [x] For an observed hanging/incorrect operation, write a focused failing behavior test at its exact service/API boundary before changing production code.
- [x] Run the test RED, implement the minimum request/query budget and matching error response, run GREEN/race and actual fault again. Do not apply an HTTP lifetime limit to healthy WebSocket/media/upload streams.
- [x] Keep `401/403/404`, existing quotas and idempotent message IDs unchanged. A failed write must not leave a late commit, attachment, leaked pool connection or duplicate replay.

### 3. Permanent acceptance and CI

- [x] Add `tools/qa/dependency_outage/{fixture,faults,database,media,receipt,run}.py` and focused receipt/ownership tests, each within120lines; split by actual responsibility when needed.
- [x] The receipt validator must reject omitted/duplicate rows, wrong bounds, unsafe cookies, false empty roster, failed recovery and cleanup. RED tests precede implementation.
- [x] Bind runtime/config/harness source hashes before/after execution. Enumerate exact-case observations, independent recovery, finite metric labels and resource ceilings.
- [x] Extend the existing `ws-session` CI profile with the independently recorded dependency report. Retain its900second budget, all other profile budgets, screenshot gates, strict privacy and source/run/original-attempt verification.
- [x] Update the relevant product-map component only if production source changes. Rebuild generated companions and source-only CI routing evidence only when their inputs change.

### 4. Review, merge and close

- [ ] Run focused native/race tests, complete real database backend (zero skips), native Contracts and the final isolated matrix on stable source.
- [ ] Inspect status/file sizes, explicitly stage, attest native preflight and create a ready `codex/*` PR with Refs #661.
- [ ] Require all hosted gates and exact-source runtime artifacts PASS. Preserve any first failure; retry infrastructure failure only on unchanged code.
- [ ] Download/verify reports, hashes and source identity; review PR, CAS-merge exact head and verify remote master parents/tree/runtime hashes.
- [ ] Update #661 with the complete matrix and limits. Close only if all five checklist rows are accepted; do not infer physical/media capacity or production deployment from this API matrix.
