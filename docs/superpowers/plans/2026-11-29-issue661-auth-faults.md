# Auth 503 and timeout implementation plan

**Goal:** accept the remaining bounded login-fault scenarios of #661 on an
owned API/PostgreSQL/TLS stack, fix confirmed failures and merge green CI.
**Architecture:** the login API leaf owns its request budget and safe response;
the composition applies that budget before maintenance admission. PostgreSQL
and Argon2 keep cooperative cancellation and synchronous ownership of work.
**Tech stack:** Go1.26.4, PostgreSQL17.6, existing Python/Docker QA controllers.

Operating brief: split_first / large / structure_no_rg; T-010 depends on T-003.
Route: `backend/internal/identity/login_user/api`; exact edges are auth_routes
registration, login service/repository, password admission and maintenance gate.
Target100/hard120 lines for new files, target8/hard16 files/tests per leaf.
Do not change password cost, four active KDF slots, zero queue, login budgets,
Origin/ACL, session expiry or production deployment.

- [ ] Reproduce clean master `2a8fce752`: real 12-request KDF burst under an
  owned CPU quota, maintenance/users/sessions table locks, stopped/paused DB,
  client cancellation and recovery. Save finite counters/status/timing only.
- [ ] Add typed failing tests for a shared login deadline, dependency errors,
  no cookie after deadline/cancellation, safe noncacheable503 and retained retry.
  Run focused Go tests before changing implementation.
- [ ] Fix only witnessed defects. Apply an explicit login deadline before the
  maintenance gate; return a generic retryable503 for timeout/dependency failures,
  while preserving invalid credentials401, capacity503 and corrupt-hash500.
  Keep DB/KDF work synchronous and cancellation-aware; never detach login work.
- [ ] Repeat the real fault matrix, including lock release after the response,
  no late session, no leaked work, unchanged session/cookie and manual recovery.
  Add receipt mutation tests and mandatory source-bound CI integration.
- [ ] Update ADR002/OpenAPI and auth feature ownership; run nearest Go/native
  contract checks, applicable registered Web checks and inspect scoped captures.
- [ ] Review explicit files/sizes and project preflight before commit. Publish
  a ready PR, wait for all exact-source CI gates, independently verify runtime
  artifact and source hashes, merge with expected-head, then verify remote master.
- [ ] Update #661 with the accepted fault scope and remaining broad scenarios.
  NAT20, full WS/upload/outage and physical acceptance stay separate.
