# Merge reviewed Actions and redeploy implementation plan

> Execute inline in isolated checkout; user authorizes all open PR merges and server redeploy.

**Goal:** Merge the remaining PR850 without weakening supply-chain guards; install and verify exact master.
**Architecture:** Review official immutable action refs, reconcile the current master, update only the existing pin registry, retain the trusted server producer/installer/smoke path.
**Tech stack:** GitHub Actions, pinned Go/Java, Python policy checks, signed retained server bundle.

- [x] Enumerate all open PRs; preserve unrelated worktrees. Only850 remains.
- [x] Reconcile850 with6b1d3040b; reproduce strict pin guard failure; verify official7.1.0/6.3.0 refs and upstream changes.
- [x] Update `tools/verify/action_pins/pins.json`; run pin/trust/release-boundary tests and native workflow validation. Record review in evidence.
- [ ] Require fresh applicable CI on reconciled head; CAS-merge850; verify no remaining open PRs.
- [ ] Await exact-master Build server and trusted production installation, or dispatch the canonical retained installer if a fresh reinstall is needed.
- [ ] Verify delivery receipt, remote/runtime source and public Web/API/browser smoke. Do not infer physical/media capacity from availability.
