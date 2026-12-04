# Issue 835: partial local observability verification

Status: **INCOMPLETE**. This record does not attest production delivery, rollback,
platform acceptance, or the complete source-to-runtime inventory.

## Source and environment

- Base: `ca9c701b216b9f44aae1fc5a6baa948ca4283c25` plus uncommitted changes.
- The 1440 px lifecycle run recorded the same worktree fingerprint before and
  after: `82c2817661e057181356bdbfdb06f276da317804ef4114e523f8263afd534296`.
  The 393 px run used the same unchanged source; this is not a committed SHA.
- Local stack: synthetic accounts, Go API, PostgreSQL, LiveKit, Collector,
  Tempo and Prometheus. Android: dedicated API 35 x86_64 emulator.

## Results

| Check | Result | Scope and limitation |
| --- | --- | --- |
| Web unit suite | PASS | 631 files, 2194 tests; local working tree. |
| Two-client lifecycle, 1440 and 393 px | PASS | Local isolated stack; screen telemetry event reached the second client, realtime recovered while voice remained connected. Not physical audibility. |
| Android malformed envelope and heartbeat | PASS | Two integration tests on an emulator and loopback WebSocket; source changes copied to a fresh worktree and verified byte-for-byte before the run. Not full app or physical audio acceptance. |
| Relay metrics and deafen trace | PASS | Synthetic relay counter and histogram stored in local Prometheus; synthetic deafen HTTP event searchable in local Tempo. Does not prove viewer delivery or UI application. |
| Go race checks | PASS | Relay and HTTP tracing packages in isolated Linux container. |
| Catalog and dashboard tests | PASS | Catalog generation check and 29 focused tests; TraceQL queries parsed against local Tempo for 15 minutes, 6 hours and 24 hours. An empty result is not a healthy signal. |
| Full contract suite | FAIL | Local Windows run encountered multiple test infrastructure failures, including path and Git configuration errors. Fast contract preflight passed; it is not the full suite. |
| Local feature acceptance | FAIL/BLOCKED | Previous full run had Windows browser zoom failures also reproduced on clean master, intermittent browser failures and skipped scenarios; visual review and platform gates remain incomplete. |
| Production publish/readback and rollback | NOT_RUN | Separate production approval is required; no production changes made. |
| Full PR/issue to signal inventory and remaining user outcomes | NOT_RUN | Metadata collected, but source, producer, consumer and end-to-end verification is incomplete. |
| Physical Android, iOS, macOS and Windows media | NOT_RUN | Emulator and browser results cannot establish physical media quality. |

Selected local screenshots were reviewed at source resolution: the 1440 px
deafen controls, screen diagnostics, and chat-recovery state were visible; in
the 393 px recovery capture the open navigation drawer obscured the recovery
banner while the connected voice controls remained visible. This is not a
review of every screenshot required by local feature acceptance.

Working files and raw synthetic run output remain in the task-local `.out`
directory. A final evidence record must bind all completed checks to the final
candidate SHA and explicitly list every remaining blocked gate.
