# Issue 648 voice recovery implementation plan

> Execute inline, task by task. Preserve the older dirty worktree; use focused regression tests before each implementation packet.

**Goal:** Restore the original voice channel after API/SFU downtime without resurrecting cancelled sessions or transferring another device's lease.

**Architecture:** Retain SDK reconnect followed by the application recovery loop. Bound admission requests, retain the exact lease acquired by a failed attempt, and fence asynchronous callbacks. Reconcile durable admission intents separately if dropped HTTP responses require server support. Preserve microphone/listener/PTT/deafen state and all current master authorization behavior.

**Tech stack:** Vue/TypeScript/Vitest, Flutter/Dart, Go/PostgreSQL, LiveKit, Playwright.

## 1. Bound stalled Web admission and cleanup

Files: `clients/web/src/voice/room_admission/{defaults.ts,request_deadline.ts,defaults_deadline.spec.ts}`; `connection_state/{store.ts,recovery_attempt.ts}` and focused recovery tests.

- [x] Copy the existing uncommitted deadline regression into this worktree; run against unchanged master and retain the failing output.
- [x] Implement a five-second abort plus promise deadline for acquire, credential and release; test timer cleanup and successful/error responses.
- [x] Reproduce a failed fresh admission followed by cleanup failure; release that newly acquired lease on the next retry, keeping automatic transfer disabled.
- [x] Test delayed voluntary-release notifications versus terminal kick/revoke and cancellation while requests are pending.

## 2. Reconcile dropped-response intent handling

Files: `backend/internal/voice/{acquire_voice_lease,release_voice_lease}/{service.go,api/http_handler.go,postgres/repository.go}` and their exact intent companions; database migration and contract/header bindings.

- [x] Run behavioral tests for same-session replay, foreign session/channel rejection, cancellation before acquisition and late successful HTTP responses.
- [x] Port only the cohesive intent changes using a three-way comparison with their old base; preserve current master ACL and dependency-outage behavior.
- [x] Verify transaction authorization ordering, exact-lease cancellation, migration idempotency and session-scoped cleanup.
- [x] Regenerate affected OpenAPI consumers and run contracts; never overwrite newer master contracts with an older generated file.

## 3. Client parity and acceptance

Files: Flutter voice `admission`, `connection_close`, `leases`, `lease_events` and focused tests; Web recovery lifecycle and UI; registered local feature scenario.

- [x] Add focused failures for bounded requests, stale generations, leave/logout/revoke/handoff, preserved mute/listener/PTT/deafen and no automatic screenshare.
- [x] Port and review only the required client changes; include only the bounded recovery lifecycle telemetry and its required generated companions.
- [x] Run Web/Flutter unit suites and builds; register and run applicable local feature acceptance including runtime targets.
- [x] Run an owned two-client API/SFU outage matrix with 2/5/15-minute real waits and receiving-media evidence. Inspect selected screenshots at source resolution. Keep unavailable device/platform checks NOT_RUN.

## 4. Delivery

- [x] Write source-bound evidence listing individual PASS/FAIL/NOT_RUN results and remaining gates.
- [x] Inventory exact changes and file sizes; run native preflight and mandatory Contracts before committing.
- [ ] Open a reviewable PR, wait for green CI, inspect failures without weakening gates, and merge only the verified head.
- [ ] Update #648 with changes, evidence and remaining acceptance. Close only if every necessary acceptance gate passes. Do not inject outages into production.

Acceptance boundary: Web full outage matrix passed on the initial recovery snapshot; the final stale-event fix has focused RED/GREEN coverage and passed the final two-minute smoke, including lost-response replay and delayed cancellation. Windows passed the stricter ten-second paired stability check. Android emulator passed the same strict check. Physical microphone/audibility, physical Android, Apple clients and production server smoke/rollback remain NOT_RUN; these prevent closing the whole issue.
