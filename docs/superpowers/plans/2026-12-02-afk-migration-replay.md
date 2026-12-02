# AFK Migration Replay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to execute this plan. Steps use checkbox syntax.

**Goal:** Preserve existing AFK voice leases when the signed migration sequence is replayed during a schema upgrade.

**Architecture:** Keep historical SQL bytes unchanged. Wrap only the exact, hash-identified migration `0015` so that it does not replace the exact validated newer `0068` constraint with a narrower historical one. Unrecognized files or constraints retain their original behavior and fail rather than being silently accepted.

**Tech Stack:** Go, PostgreSQL 17.6, embedded SQL migrations, isolated integration schemas.

### Task 1: Reproduce and guard the historic migration

**Files:**
- Create: `backend/internal/database/migrate/afk_replay_integration_test.go`
- Create: `backend/internal/database/migrate/replay_guard.go`
- Create: `backend/internal/database/migrate/replay_guard_test.go`
- Modify: `backend/internal/database/migrate/run.go`

- [x] Apply migrations through `0068` to an isolated database, seed a synthetic `AFK_MOVE` lease, and verify replay fails at `0015` before the fix.
- [x] Guard only `migrations/0015_extend_voice_lease_revocation_reasons.sql` when its normalized SHA-256 is `90ff2e62632e8d1130220ffb680c7027f7df6a69f5a9ad1b63e3f0a2fb19ec0b` and PostgreSQL reports the exact validated `0068` constraint.
- [x] Verify upgrade creates `voice_recovery_intents`, preserves the lease and supports a second replay.
- [x] Verify altered migration bytes or an unrecognized constraint are not silently bypassed.
- [x] Run all migration package tests using pinned Go 1.26.4 and disposable PostgreSQL 17.6; no Go tests skipped.
- [ ] Complete native contracts, repository preflight and source-bound hosted CI before merging.
- [ ] Inspect production migration state and prepare an exact signed release; do not infer production's failure cause from synthetic data.
