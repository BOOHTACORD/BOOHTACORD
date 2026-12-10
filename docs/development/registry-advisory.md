# Registry advisory and the local test loop

Use the advisory when a change touches `tools/qa/local_features/features.json`
and you need to identify the nearest registered tests. Run preflight from the
repository root to establish the required checks for the same base.

```text
git rev-parse origin/master
python -m tools.ci.preflight.run --base <base-sha> --json
python -m tools.ci.select_changes.registry_advisory --base <base-sha> --source working
```

Use the exact base SHA printed by Git. For a different target branch, resolve
that branch's SHA. The default `working` source includes committed, staged,
unstaged and untracked changes. Use `--source head` when reviewing the committed
snapshot. The advisory reads its registry and catalog from that commit.
Add `--explain` to see the path, first matching rule and map digest for
each observed or proposed check. An unavailable explanation appears as
`null`. The selection results are still available in the main report.

The `observation` field reports the Git scope and the original CI plan.
The `advice` field reports how the registry delta maps to known owners.
Use `runnable_added_tests` for newly registered files verified against the
selected snapshot. If the advisory is conservative, check its reason and use
the original scope from preflight. Run the existing check for each applicable
platform in its own toolchain.

For example, the following commands run two Web tests from a registry-only
advisory. Substitute paths emitted for your change and preserve the package's
working directory.

```text
npm --prefix clients/web test -- src/realtime/connection_lifecycle/readiness.spec.ts
npm --prefix clients/web test -- src/voice/attempt_owner/corpus.spec.ts
```

Record three results with the exact source SHA or working fingerprint.

- **Local tests.** Record the commands, exit codes and observed outcomes for the
  smoke or unit tests you ran.
- **PR and merge.** Use the [preflight review](codex-ci-readiness.md#explicit-review-input).
  Keep Contracts and `ci-required` in the required set. A hosted check that
  has yet to run remains pending with its job name and reason.
- **Runtime, release and physical acceptance.** Use the preflight acceptance
  plan to identify the required checks. Record the platform and actual result
  for each. Leave checks awaiting devices, a release or a runtime environment
  pending.

If Git or the working fingerprint changes, rerun the advisory and preflight
before using their results.
