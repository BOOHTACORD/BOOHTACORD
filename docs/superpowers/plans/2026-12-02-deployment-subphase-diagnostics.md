# Deployment Subphase Diagnostics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to execute this plan. Steps use checkbox syntax.

**Goal:** Identify the last validated rollout stage on installation failure without publishing server output or changing the signed release.

**Architecture:** Reuse the rollout's fixed private timing markers, validate a bounded ordered prefix, and map it to an allowlisted failure code. The current installer passes its existing failure marker callback through the deployment function; successful rollout validation remains unchanged.

**Tech Stack:** Python unittest, signed release installer, GitHub Actions delivery receipts.

### Task 1: Report fixed rollout failure stages

**Files:**
- Create: `tools/release/install/rollout_failure.py`
- Create: `tools/release/install/phase_catalog.py`
- Create: `tools/release/install/test_rollout_failure.py`
- Modify: `tools/release/install/diagnostics.py`
- Modify: `tools/release/install/docker.py`
- Modify: `tools/release/install/run.py`

- [x] Add failing tests for partial marker sequences, cleanup, invalid or private content, installer propagation and fixed public codes.
- [x] Implement `classify(raw)` with an 8,192-character bound, monotonic timestamps, the existing fixed `ORDER` and a conservative fallback.
- [x] Mark configuration, writer guard, rollout preparation and timing validation; classify validated existing markers if the rollout subprocess fails.
- [x] Run focused installation and delivery tests on Linux: 32 passed.
- [ ] Run native contracts and repository preflight on the exact staged source; retain the actual skipped-check counts.
- [ ] Open a PR and wait for required hosted CI before any merge or production retry.
