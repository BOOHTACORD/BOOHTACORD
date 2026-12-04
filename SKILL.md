# Repository working method

This working method is subordinate to [PROJECT_MANIFEST.md](PROJECT_MANIFEST.md).
Use the accepted [project amendment #874](docs/development/module-boundaries.md)
to Slavik Gym, with native projects and state ownership as routing authority.

1. Classify each packet as small_direct, split_first, branch_sync or review_gate.
2. Read PROJECT_MANIFEST.md, AGENTS.md, the native manifest and the scenario's known entrypoints.
3. Record the route, preservation baseline, files, checks and stop condition.
4. Trace calls, state owners, callbacks/timers and reverse consumers across modules;
   expand diagnostic search as needed, then restrict the implementation diff.
5. Add failing regressions for behavior changes; baseline existing behavior and
   public contracts before structural changes. Preserve original negative controls.
6. Run the nearest native checks; release checks must reject skipped Go tests.
7. Record observed results in evidence; compilation does not prove live media.

Keep a cohesive responsibility and explicit state/resource ownership. Split on
independent contracts or lifecycles; keep coupled transitions/errors/cleanup
together when that makes the scenario easier to follow. Size and file counts
are diagnostic only. Composition roots may orchestrate executable behavior;
shared must not accumulate unrelated domain rules or cyclic dependencies.
Read generated/vendor schemas, adapters and targeted fragments; retain their
provenance. Use native formatting instead of compressed one-line operations.
Do not create route registries or generated completion receipts as substitutes
for actual source changes and tests. structure.config.yaml is a route legend.

The [current requirements](docs/requirements/current.md) own the evolving product scope under PROJECT_MANIFEST.md. GitHub is the sole delivery provider under ADR-011-github-delivery; ADR-012 prebuilt signed releases supersedes its source-build/rebuild mechanics.
The owner's 2026-10-01 reorganization request supersedes the obsolete GitVerse
provider assumptions in the supplied 2026-09-28 proposal. The stack, ACL,
application identities, signing identities and no-backup constraints remain.

During public path migration, keep consumed entrypoints only as forwarding wrappers.
Never maintain duplicate runtime implementations. Remove wrappers only after
updating their callers and validating the documented canonical entrypoints.

Finish non-trivial packets with the required Slavik Gym report. Keep incomplete
physical acceptance and unavailable platform checks explicit.
