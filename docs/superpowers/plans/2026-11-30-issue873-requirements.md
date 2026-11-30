# Portable requirements authority — #873

Goal: a clean checkout contains the normative requirements, their provenance,
accepted amendments and a short bootstrap; no personal file is required.
Runtime, network policy, release claims and outstanding product gates stay intact.

## 1. Preserve and reconcile

- Preserve the original brief byte-for-byte in `docs/requirements/legacy/`;
  its SHA-256 must match `backlog/approved-requirements.json` (39 stable REQ IDs).
- Add `docs/requirements/current.md`, `amendments.md`, `reconciliation.md` and
  `manifest.json`. Keep CAP-1…CAP-10 in the existing SPEC.
- Record applicable accepted decisions separately from proposed or superseded
  decisions. Identify narrow replacements, owner sources and unknown history.
- Update only the affected ADR headers/text and bootstrap/platform summaries.
  Do not change the module/file-size methodology tracked by #874.

## 2. Make validation fail closed

- First add failing regressions in `tools/verify/spec_traceability/test_*.py`
  for missing repo text, lost REQ/CAP, bad provenance, unresolved local normative
  references, replaced decisions and optional explicit legacy provenance.
- Implement bounded Python validators under that same leaf. Keep
  `verify-spec-traceability.ps1` as its cross-platform compatibility entrypoint.
- First update `tools/ci/preflight/test_related_checks.py` expectations, then
  change `related_checks.py`: repository traceability for requirements/backlog,
  relevant ADR and bootstrap diffs; no workstation-file availability gate.
- Use existing tools-test discovery and Contracts CI; no duplicate test runner.

## 3. Acceptance and delivery

- Run focused unittest suites and traceability on Windows and Linux. In clean
  checkouts, unset the legacy variable and prove the repo-only default; explicitly
  supplied invalid provenance must still fail. Inspect bootstrap Unicode/links.
- Run `python -m tools.ci.native.contracts`, applicable generators and the full
  preflight with reviewed applicability for the actual diff before committing.
- Record exact results and limitations in an evidence report, not fabricated
  physical/media passes. Review source-only diff and unchanged stable IDs.
- Create a normal PR, wait for required green CI, merge the reviewed head and
  verify master tree identity. Update and close #873 if its acceptance passes.

No server deployment. Execution stays in this chat on the isolated
`codex/issue873-requirements` worktree.
