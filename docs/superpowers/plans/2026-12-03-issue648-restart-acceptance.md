# Issue648 current-client restart acceptance implementation plan

**Goal:** verify current Web, Windows and Android recovery through independent API/SFU restarts, fix demonstrated defects and deliver only after exact-source CI. Close the parent issue only if every required acceptance gate passes.

**Architecture:** reuse tools.qa.voice_recovery and its owned API/PostgreSQL/LiveKit controls, accepted Web/Flutter attempt owners and pinned native SDKs. Keep real-duration outages and original negative assertions. No second QA framework, media policy rewrite or production fault injection.

**Tech stack:** Go1.26.4, Node24.18.0/Vitest/Playwright, Flutter3.47.7/Dart3.13.5, Windows desktop and dedicated API35 Android QA emulator.

Execute sequentially in this chat; no agent delegation. Applicable executed runners provide independent runtime verification.

## 1. Baseline and environment
- [x] Isolated codex worktree from ca9c701b216b9f44aae1fc5a6baa948ca4283c25; accepted #876 and subsequent reconnect/delivery fixes retained.
- [x] Read current requirements, owner boundaries, native manifests, #648 criteria and existing harnesses.
- [x] Record fixed source/build/harness identities, native bridge alignment and device/SDK inventory.
- [x] Retain the first Web setup transport FAIL. A diagnostics-only repeat passed the full matrix without replaying mutations; initial root cause remains unconfirmed and is not declared fixed.

## 2. Current Web acceptance
Files: tools/qa/voice_recovery/run.py, scenario.mjs, outages.mjs, intents.mjs and existing PTT/client-lifecycle helpers.
- [x] Run unchanged full real-duration API120/SFU120/both300/both900 matrix with independent browser contexts, actual decoded synthetic audio, original-channel/PTT checks, lost-response replay and acknowledged cancellation.
- [x] Inspect native-resolution recovery/restored/cancel captures; record source stability and owned cleanup.

## 3. Native outage cases
Files: tools/qa/voice_recovery/native.py, native_plan.py/test_native_plan.py (if needed); clients/flutter/integration_test/issue648_recovery_test.dart; test_driver/issue648_recovery.dart.
- [x] Preserve default original combined120s scenario; add explicit api/sfu selection with fail-closed result/role validation and focused negative tests before implementation.
- [x] For API-only require retained exact connected Rooms/lease and no recovery interruption; for SFU/both require fresh lease/Room and stable populated original-channel recovery. Keep listener/mute and explicit Leave/no-late-rejoin assertions.
- [x] Execute all three cases on matching Windows and Android builds with current original controllers, source alignment and per-target binary/kernel hashes. Distinguish same-process authenticated peers from independent-device audio proof.
- [x] No product recovery defect reproduced in completed acceptance; application source unchanged. The demonstrated QA coverage/result-validation gap has focused negative tests and all six real native cases.

## 4. Review and delivery
Files: scenario registration tools/qa/local_features/features.json and focused evidence/voice/issue648-restart-2026-12-03.md, relevant ownership/backlog companions only when changed.
- [x] Necessary units/analyzer/build, generators/source reviews, native Contracts and reviewed preflight; exact-file staging without ignored SDK/media/credentials.
- [ ] Green exact-head hosted CI, reviewed merge tree and merge to master; update #648 with actual results and remaining gates.
- [ ] Full #648 closure requires physical Android/human audibility, supported Apple and real-server delivery/smoke/rollback/telemetry proof. Missing gates stay NOT_RUN/BLOCKED. No production restart is authorized by this isolated acceptance task.

## 5. Bounded CI failure repair
- [x] Reproduce the separate Firefox decoded-mute failure on unchanged master; retain original CI/local FAIL and diagnostic scope.
- [x] Correct only the receiver meter's fixed-drain assumption with a bounded real-PCM silence observation, unchanged threshold, disabled derived track and active/unmuted negative controls; reject missing/invalid/queued-loud windows.
- [x] Final nine units,23 owning Firefox/Chromium cases and native Contracts pass. Reviewed preflight, exact-head green CI and merge remain delivery gates.
- [x] A subsequent WS/session dependency-media failure stays unconfirmed after full unchanged-master20-case PASS. Split only its ambiguous three-operation source frame; six focused real media cases and native Contracts pass. Preserve original FAIL, exact assertions/budgets and final CI requirement.
