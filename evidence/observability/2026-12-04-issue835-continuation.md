# Issue 835: continuation on isolated worktree

Status: **INCOMPLETE**. Base `aa887882dc77f1f323b9053b4bf1002bb78d4563`;
the candidate remains uncommitted. Results below belong to local snapshots,
not an attestation of a final SHA, production, or complete issue acceptance.

| Check | Result | Scope |
| --- | --- | --- |
| Web unit | PASS | 637 files, 2218 tests on the candidate before later dashboard and documentation-only edits. |
| Flutter unit | PASS with skips | 2130 passed; two macOS updater tests and two opt-in runtime tests skipped. The two runtime tests passed separately against local Collector and Tempo. |
| Go integration | PASS | 144 tests on isolated PostgreSQL, including cursor, AFK and tracing. |
| Stored traces | PASS | Synthetic real Web and Flutter SDKs through relay and Collector to local Tempo; not production authentication or physical media. |
| Android | PASS | Malformed-envelope telemetry and heartbeat tests on API 35 emulator; fingerprint `780aca832666c40b16035a98c74d610c34f6a2a6bcab94fd911280e4a219fd5c` before and after. No physical audio claim. |
| Windows | PASS | Windows debug integration test reconnects after malformed envelope. Missing updater SDK was installed using the repository's checksum-pinned SDK preparation; no installed update or physical audio test. |
| Contracts | PASS with skips | On an isolated Linux snapshot, 2022 tests ran with 28 skipped; nine Tempo and five Windows lock tests passed separately. Remaining macOS tests were unavailable. Candidate manifest SHA-256 `396a779932ebf614a0ca9c93a90ceab30acdacbf63e71f5a3c5a1f623c27b90c` predates later consumer-test and evidence-only edits. |
| Grafana QA | PARTIAL | Local Grafana displayed synthetic recovery duration. With persisted test data, a QA-only Tempo tag range corrected missing tag scopes for a 24h selection. Some narrower empty windows still showed warnings; absence of observed tags is not success. Production datasource was not changed or verified. |
| Source inventory | INCOMPLETE | `2026-12-04-issue835-source-inventory.json` records 526 PRs, 299 standalone closed issues and 41 closed-unmerged PRs with source and signal candidates. Individual source-to-runtime review is not complete; 64 merged PRs are not direct ancestors of the source base. For 63 issues, a PR title mentions the issue number; this is not proof of implementation. |
| Consumer classification | PARTIAL | All 314 catalog records have conservative source-only triage: 129 declared references, 130 consumer reviews needed, 55 potentially unused. Five `app.voice.*` events have a sampled user/session-scoped regex consumer. The RNNoise and RTP audio samples are separate variants. External consumers, production dashboard execution, stored data and retirement decisions remain unverified. |
| HTTP dashboard split | PASS locally | Nine synthetic Collector-to-Tempo runtime tests passed, including 401/404 denial, 429 throttling and 500 error separation between dashboard panels. An error-status deadline may also have a 4xx response. No production Grafana publication or readback. |
| Full feature acceptance | INCOMPLETE | All 29 automated Web stages passed, including synthetic LiveKit and the real-stack 1440/393 px journeys; source fingerprint `c236c83f3cc0ecd40caeafab2dd3bce49111c18a420676a4f21ef2065ea48983`. The report has 835 screenshots and full visual review `NOT_RUN`. Two current recovery screenshots were inspected: the 1440 px banner and voice state were visible, while the 393 px navigation drawer obscured most of the banner. Platform and complete visual review gates remain open. |
| Preflight | BLOCKED | The contract subcheck, product map, flow generator, client registry and diff check passed after copying the Web artifacts finished. Manual applicability review and required acceptance remained unverified. This preflight predates this evidence-only update. |
| Production and release | NOT_RUN | Production publish, current datasource readback, rollback, physical media and final source-bound CI remain unverified. Separate production approval is required. |

`app.realtime.recovery.duration_ms` measures interruption after ready to the
next `connection.ready`, not application-state restoration or voice recovery.
AFK telemetry records lease revocation or failure, not confirmed arrival. Screen
relay acceptance does not prove viewer presentation. Local screenshot and trace
artifacts stay in the private task `.out` directory.

Web and native RNNoise emit bounded, sampled status/reason and coarse lifetime
counter flags through the existing `voice.audio.sample` operation. The adapter
reports fallback after browser fallback configuration and distinguishes a failed
fallback; native leaves unsupported
or zero-valued counters unknown. The relay accepts explicit vocabularies and
removes device data. Focused client and relay tests passed, including actual Web
and Flutter SDK → relay → Collector → Tempo with synthetic input. Panel 69 was
queried against the isolated store. Physical audibility and production remain
NOT_RUN. An old relay strips the added fields; deploy the server before clients.

Next: complete individual source-to-signal/consumer classifications and missing
user-outcome instrumentation, review all required visual and platform acceptance,
and perform source-bound CI and separately authorized production readback,
deployment and rollback verification. Missing evidence remains NOT_RUN/BLOCKED.
