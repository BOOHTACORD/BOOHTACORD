# #835 — Operational counter delivery and on-demand LiveKit snapshot

- Date: 2026-12-18. Base `28c65afcbe02642620fdf9ad72df9bf1b3cdcf5b`.
- Tested staged source tree `bf1bc5e927343b773b54b965853695f36e1c1821`; subsequent changes are this evidence record and the test-only `backend/internal/observability/start_metrics/incident_export_test.go` companion. The runtime production source and dashboard queries are identical.
- Actual fixture PASS (`190.781s`), source identity before and after identical. The staged build reports Web `1.0.56` and API `service_version` equal to the base revision. Candidate identity is bound separately by the exact tree and fixture worktree digest `2b9187e727085a6f91e7c47c553c25ea35ce589e144b923f2deeb999943b28fc`.
- Owned isolated TLS Web/Go/PostgreSQL/LiveKit/Collector/Prometheus/Grafana. Prometheus loaded `prometheus.remote.yaml`, including the Collector-only application metrics scrape. No production services, installed desktop client or physical media were exercised in this packet.

## Source and verification

Four bounded counters share their existing native validation and increment transitions with an OTLP mirror, so operator panels use exactly one authoritative metrics source. The three LiveKit counts share the existing private on-demand snapshot. Its marker is absent before an attempt, zero after failure, and a collection timestamp after success. The dashboard and alert require a fresh marker, heartbeat and healthy Collector for that same API source. No periodic RoomService participant crawl was added.

The new Go regression checks failed before implementation for missing OTLP outcomes and snapshot observation state. The focused Python consumer check also failed before the new consumers were added. Native Go packages `./internal/observability/http_metrics`, `./internal/observability/observe_dependencies`, `./internal/app/observability_routes` passed. The full native Contracts check on the tested tree (`python -m tools.ci.native.contracts`, Linux) passed, including catalog, remote topology and pinned PromQL validation. Its initial run found two pre-existing assumptions about the final dashboard panel positions and absence of any `up` predicate. Tests now preserve the existing capability panel positions/overlap/layout and permit only the Collector scrape health selector in the remote rules. Hosted CI first identified the existing OTLP startup integration test still calling the old snapshot method signature. Its call now passes the successful result explicitly and verifies the new marker in the actual OTLP payload. The focused startup Go test passed. Complete backend static (`go vet ./...` and `go build ./...`) passed on Windows and Linux; the exact revised tree `df9e999eee76735f6b57755e84b6df98d0144115` also passed a fresh full Linux Contracts run. The later change to that tree is only this evidence text. The source catalog check, product map parity/generation/transition and flow contract generation checks passed. Catalog contains 323 records, of which two require a consumer decision.

## Actual product and stored metrics

An authenticated Web fixture exercised HTTP client-policy checks (invalid selector `400`; unconfigured local catalog `503`), invalid multipart attachment `400`, invalid WebSocket resume cursor (`connection.resync_required`, then `connection.ready`), two real Web voice peers, a synthetic canvas screen published through the product UI, an administrative voice kick, and admission close. The synthetic source was used only for the screen picker. Both SFU revocation queue records reached completion with notification emitted; the kicked participant disconnected while the administrator remained connected until close.

| Native counter and stored OTLP mirror | Bounded labels | Checkpoints (equal cumulative values) |
| --- | --- | --- |
| `voice_platform_client_update_checks_total` | `platform=unknown,result=invalid` | 1, 2, 2 |
| `voice_platform_realtime_reconnect_outcomes_total` | `outcome=resync_required` | 1, 2, 2 |
| `voice_platform_upload_failures_total` | `reason=invalid_multipart` | 1, 2, 2 |
| `voice_platform_voice_sfu_revocations_total` | `outcome=confirmed` | 1, 2 |

Background Web update retry increments were independent of the controlled invalid-selector count. The `platform=web,result=unavailable` store value 5 lay in the native interval [4,5]. Earlier fixture attempts failed on a Grafana navigation/test step and a strict equality assertion for this concurrently changing background count. The corrected fixture completed all source/store and rendering steps. All query rows were bound to the exact API `service_version`, nonempty service instance and Collector job.

| Snapshot phase | Participants | Streams | Screen streams | Result |
| --- | ---: | ---: | ---: | --- |
| Idle | 0 | 0 | 0 | Native and stored observed zero |
| Active | 2 | 1 | 1 | Native and stored positive |
| After admission close | 0 | 0 | 0 | Native and stored observed zero |
| Owned SFU stopped | — | — | — | Native counts absent, marker 0, gated query absent |

Actual dashboard expressions for incidents 28–31 returned positive rates for the bounded outcomes above and for `web/unavailable`. Panel 32 returned no observation of failed dispatch; this branch is covered by the focused native counter regression, and is not a live failure-count claim. After stopping only the owned Collector, all five counter queries returned empty. Pinned promtool additionally verifies missing, expired, failed, wrong-source and Collector-down snapshot samples and the stale-client alert trigger. Ancillary native samples observed on this source: catalog reload failures 8, valid 0, revision 0, last-success timestamp 0, realtime event delivery histogram count 23. These native values do not attest storage for the native transport or success of the local unavailable catalog.

## Visual receipt and cleanup

Inspected all six 1500×850 Grafana solo-panel screenshots at source resolution. Panel 19 visibly moves from measured zero to two participants, one stream and one screen (the two latter lines coincide), then measured zero. Panels 28–31 display the observed labels and positive rates. Panel 32 displays `No data / unobserved`. The rendered history and the explicit outage instant queries serve different scopes.

The local runtime receipt `.out/issue835-operational-metric-consumers/runtime.json` has SHA-256 `cf25f4cb8bbc9faf11cc66a1192ce60a577abf806e5e022861137cb055aa25f4`. SHA-256 of screenshots in its directory:

| File | SHA-256 |
| --- | --- |
| media-snapshot.png | `0233d80167c168d38db31d742b7df40451dad31af652b35cf957b4831598df53` |
| incidents-28.png | `1e68e469cb7e165ea5dfbb37e712cb4f4b1bf3332875e89135ce735676d12914` |
| incidents-29.png | `e4355e1677d5544d698d35a6be46679ef2b957f630e3d6377043a62dbdd0a916` |
| incidents-30.png | `c6114db4fe42d6f015244ffe54b61feb5a65e0d2c890afe79a1b5f2af683983f` |
| incidents-31.png | `00e946d1d4e318c936cf792c104df7ed6a7aa5678eb5208391368fe39d6c2f74` |
| incidents-32.png | `1f7ecc73f50ef15a6b96165e4d28f323b773eb8d323c5a13064bd0de246fbb8e` |

All owned containers, networks, volumes and images were removed. Hosted required CI and merge are separately verified by the PR. Production and physical acceptance remain NOT_RUN for this change.
