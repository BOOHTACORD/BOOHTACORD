# Cohesive module boundaries — #874 implementation plan

**Goal:** replace mandatory numeric sharding with responsibility/state/contract
boundaries and prove one behavior-preserving structural pilot outside voice.

**Architecture:** native manifests and causal dependencies remain authoritative.
The requirements packet has one ordered validator, plus separate Python CLI and
PowerShell entrypoints. Consolidate only its private validation implementation;
preserve the public `verify(root, legacy=None)` contract, errors and ordering.

**Stack:** Python standard library, PowerShell, existing native CI; no new framework.
Execute sequentially in this chat; no agent delegation or external skill required.

## 1. Baseline and boundary

- [x] Start at master `2cdd98754c325dfcb47755916970ce9c0b01edc6` in an isolated worktree.
- [x] Inspect root instructions, toolchains, exact validator and reverse consumers.
- [x] Run the existing 27 focused regressions before source changes.
- [x] Add process-contract tests in `tools/verify/spec_traceability/test_entrypoints.py`;
  run them before moving implementation. A pure refactor keeps its baseline GREEN;
  invalid-packet controls must still return nonzero. Do not invent a behavior change
  merely to force a failing test.

## 2. Update the working contract

- [x] Add `docs/development/module-boundaries.md` as the semantic owner of criteria,
  causal/reverse-reference search, composition roots, formatting and vendor/generated rules.
- [x] Align `AGENTS.md`, `SKILL.md`, `START_AGENT.md` and `structure.config.yaml`.
  Keep native routing, security/ACL, dependency boundaries and every CI/evidence gate.
- [x] Check active instruction consumers for old blanket rules. Historical plans
  and third-party documents retain their original dated scope.

## 3. Structural pilot

- [x] Move `sources.py` and `decisions.py` implementation into `verify.py` and
  remove the now-private helper modules after confirming their only consumers.
- [x] Leave `run.py`, PowerShell wrapper and all original tests unchanged.
- [x] Preserve algorithms and failure order; format normal statements for reading.
- [x] Compare baseline/current behavior and function ASTs. Measure actual cross-file
  calls for the same complete valid CLI scenario before/after, including retained
  interface boundaries. Counts are evidence, not a new target or gate.

## 4. Acceptance and merge

- [x] Run focused/native Contracts, dependency/link/traceability checks, generators
  and reviewed preflight for the actual diff; verify Windows and normal Linux checkout.
- [x] Record measured path, external contracts, controls and limitations in
  `evidence/architecture/issue874-module-boundaries-2026-11-30.md`.
- [ ] Create a normal PR, wait for required green exact-head CI, verify merge tree,
  merge to master and close #874 only if all acceptance criteria pass.

Voice ownership/recovery belongs to #876. No product algorithm, UI, native client,
dependency, signing, network or deployment-policy change is part of this pilot.
