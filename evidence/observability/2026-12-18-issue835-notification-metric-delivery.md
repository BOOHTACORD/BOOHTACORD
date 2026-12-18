# #835 — private notification metrics through the remote monitor

- Date 2026-12-18. Base eba05ed19b2635f8d6dbfd6c44fc5eed30837e5f; tested staged source tree 91ecbefcb5f9a0693158b1041a3ff52ed2f7b946. Fixtures use the exact source tree SHA as API resource version; a release must use its actual immutable commit version.
- Pinned PostgreSQL 17.6, Collector 0.161.0, Prometheus 3.11.2, Tempo 2.10.3, Grafana 13.3.0. All runs used owned loopback ports and databases. External provider, device, physical and production acceptance were NOT_RUN. The provider boundary in the worker fixture is owned TLS.

## Baseline and change

The baseline test-only staged tree 744a69de2efa8a06e54d06affb9873e1ba9d3f6b ran actual API startup, real notification workers and existing private registry against the actual remote Collector and Prometheus configuration. The native observer was healthy, both workers completed an iteration, and a persisted synthetic raw reason was sanitized to other with count 4. Prometheus stored 22 control series from the same API exporter but no notification metric families. The focused stored-series assertion failed as expected. Baseline receipt SHA-256 1b6a08a44707c9b1041db30907b45edc13b9a81a8176f37becfb0b251b86d9a0; elapsed 60.906s; owned cleanup zero.

The database collector exports the same bounded native snapshot using observable OTLP instruments and the existing private provider; callback cancellation is bounded and owned by the application lifecycle. Failed database observation exports health 0 and omits the companion snapshot. The worker mirrors its native health/tick gauges and explicit processing histogram boundaries. The native diagnostic registry remains available. The installation gateway's finite metric allowlist is unchanged, and the new mirrors are excluded. There is no new scrape target on the application or relay host.

The existing dashboard and API alert group select only the Collector job and API service. Current snapshot gauges require observer health and fresh worker timestamps; historical rates retain their selected window. The remote monitor installs the six API notification rules. The two independent relay-only rules remain associated with the publisher scrape and are excluded from the remote guild profile. The native private mirror has a documented operational diagnostic role. The catalog has 332 signals including nine explicit OTLP mirrors, with zero consumer_needed.

## Exact isolated evidence

The actual API startup and private registry proved 13 bounded native samples across the eight non-histogram families. Actual stored Prometheus proof included 16 named checks: persisted retry count 4 with sanitized reason, enabled 0, queue stages, active subscriptions, both worker health/timestamp values and the actual database availability transition 1→0→1 with the durable count preserved after recovery. During database failure, the native registry omitted companion results. Ten dashboard queries returned exactly the same counts, values and labels via direct Prometheus and the provisioned Grafana datasource proxy. Each of eight API queries returned zero for a mismatching scrape instance; relay panels were empty in this guild-only fixture. All six API alert rules were present in Prometheus; the publisher group was absent. Deterministic pinned rules/query fixtures exercise missing/stale sources, single-worker loss, database outage, prior process, duplicate diagnostic scrape, threshold volume and relay independence. Operational alert-provider delivery is NOT_RUN.

The real Web Push worker performed two independent synthetic TLS requests with encrypted Web Push and durable PostgreSQL provider-accepted states. The first native histogram count was 1 at each eligible/provider-accepted phase. The subsequent stored count and +Inf bucket were both 2 at each phase, and the durable provider-accepted counter advanced from 1 to 2. Direct and Grafana query scopes were independently verified against the exact configured remote monitor. The p95 is a quantile of two controlled measurements. The final actual p95 query returned the two finite values 0.048s and 0.2425s directly and from Grafana. The rendered panel 7 shows labeled eligible and provider_accepted points with automatic millisecond display and no inferred continuous activity. An earlier range panel returned no data during the brief fixture window despite available instant results; final rendering took place after the next actual scrape, using the observed Prometheus clock.

An intermediate visual check exposed default range-stat aggregation displaying an old green zero after the stored observer recovered. The current source uses instant queries for two status cards, explicit Available/Unavailable and Enabled/Disabled color mappings and unknown/no-data handling. Actual final Grafana panel 1 shows green Available after recovery and red Unavailable at the stored outage sample. Screenshots reviewed at 1500×850. The final histogram panel uses seconds and the bounded stage legend. Earlier queries anchored to the host timestamp missed the range samples; the final fixture uses actual Prometheus evaluation time for direct/proxy comparisons. Earlier attempts are retained locally and excluded from UI PASS.

The initial native Contracts run identified the pinned LiveKit monitor artifact change. The new source-only supplement validates the exact co-located and remote monitor config hashes after native peer/port/allowlist validation and actual rule provisioning. Historical records remain immutable. The final source tree 17aa6b85b7f06d020a67990e43668686885e4cea differs from the runtime-tested tree only in the notification feature component mapping and its two regenerated product-map views. The runtime producer, consumer, config and tests are byte-identical. Full final Contracts passed 2478 Python tests (44 skipped) and all pinned native verifiers on that exact source, and complete Linux Go vet/build passed.

## Receipts

| Receipt or capture | SHA-256 |
| --- | --- |
| candidate-runtime.json | 144f843e46527190c9a7fce6d4023a42c015253eb59d97e48fa5b2a071575c5a |
| focused-runtime.json | 380b352af0167c8c2985a76afb79031c6a05df5f4a0d5df394d1ba8292eba8bf |
| candidate-grafana.png | 647459db9ed0ee1e9adfdcc3fef101544f1d3f7a1f6c60e46d942d54421f3b38 |
| outage-grafana.png | 3c9994f02c1132ce30a6a7bbfa97449d1c5cfbe6216606dc242e5578250ddd5b |
| worker-runtime.json | 37c460da9f7d001515cb62b6c5404f3561dc79f90561378c9d0f87bcb487d983 |
| worker-grafana.png | 3d53fb53591cf1cce2a1bf554957d13d39a91c0804864b931a540e45e08b1628 |

Receipts are in .out/issue835-notification-metric-delivery. The candidate API run took 87.407s, focused real-PostgreSQL run 29.0s, worker runtime 84.969s. Final receipts show identical source identity before and after each run and zero owned resources remaining. The normal focused Go suite passed all 49 tests across seven packages with zero skips, including private gateway-name exclusion and worker histogram fidelity. Product-map transition, generated outputs, source catalog and pinned promtool's three fixture files passed.

| Acceptance | Result |
| --- | --- |
| Actual isolated API registry → Collector → remote Prometheus → Grafana, fresh/outage/recovery and histogram | PASS |
| Actual source remote group provisioning; pinned rules/queries semantics | PASS |
| Real external provider or OS/device display, publisher live private relay scrape/storage | NOT_RUN |
| Production deployment, current deployed Grafana readback and operational alert delivery | NOT_RUN |

Hosted CI and master merge are tracked separately in the PR and issue. No new production authorization is implied. The external publisher owns the independent relay metrics endpoint and real delivery environment; installation operator owns deployed API/monitor publication and readback after explicit authorization.
