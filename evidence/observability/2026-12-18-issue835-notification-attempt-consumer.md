# #835 — Notification transport attempt consumer

- Date: 2026-12-18. Base `bed64e6d42785de9a3f8a62a52ed9893c9173d31`; tested staged source tree `fdde08c0285734666ff300131eba7688d4ce4838`.
- Source identity before and after identical, worktree digest `82714a4534d078a842d7c08c77a41561da63555dba7c14b1286e97ea51ade495`. API resource version is the exact base SHA because the packet changes dashboard and test sources, with no production worker changes.
- PostgreSQL 17.6, Collector 0.161.0, Tempo 2.10.3, Grafana 13.3.0, private owned local fixtures. Real external provider, installed client, physical delivery and production acceptance were NOT_RUN.

## Changes and native evidence

Traces GLOBAL panel 94 displays the bounded actual transport result, transport, reason, duration, status, API version and link into the trace. The notifications dashboard links to this investigation. The query requires incompatible attribution filters to be All. Provider and relay acceptance refer to their respective transport boundary; the dashboard treats device display as unknown without separate evidence. A configuration failure can leave a scheduled retry despite the raw transport result.

The new dashboard/catalog regression passed two tests after failing against the baseline. The native `tracing_runtime` tests passed all six Web Push subtests and the mobile relay receipt-recovery scenario with the actual worker, SDK Web Push, signed paired relay request, PostgreSQL, telemetry provider and loopback TLS fixtures. Native Web Push encryption and the pinned endpoint validation/transport were executed; the test dialer routes the request to its owned TLS fixture. The mobile relay uses separate stored state, registered/activated device and actual private HTTP handler. Its response was lost after relay commit, and one receipt poll recovered the one durable relay job. The fixture checks the persisted attempt marker before I/O, committed outcomes, and pending or invalid binding state.

| Actual transport response | Stored trace outcome / reason | Durable worker observation |
| --- | --- | --- |
| 503 then 201 | retry / provider_error; accepted_by_provider / none | One retry then provider accepted, two attempts |
| 410 | invalid_binding / invalid_binding | Binding invalidated |
| 401 | permanent_failure / configuration_error | Retry scheduled |
| 400 | permanent_failure / provider_error | Permanent failure |
| Connection lost after request write | delivery_unknown / transport_unknown | Ambiguous |
| No configured transport | No transport span | Attempt with configuration_error retry |
| Mobile relay committed, response lost, receipt recovered | accepted_by_relay / none | One accepted relay job, one send and one receipt lookup |

Native private HTTP exposition passed 29 bounded metric-sample checks on seven distinct families: notification results and processing duration; relay results, observer up, pending, oldest age and sending enabled. Relay acceptance was measured with provider acceptance zero. These observations are local exposition. No Prometheus storage was exercised for these seven families in this packet.

The initial actual worker tests passed, while three existing dispatch-delivery fixture checks failed in a broader run. One independent baseline run passed nine tests, the first candidate repeat failed nine, and the diagnostic repeat of both passed nine. The cause was not conclusively established. The test clock is now anchored to the persisted outbox due timestamp plus two seconds and includes precise failure diagnostics, while preserving the original state assertions. The final rerun passed the actual worker tests and broader PostgreSQL-backed focused tests in web_push, relay_sender, dispatch_delivery, dispatch_delivery/worker, observe_delivery and activate_device.

The complete native Linux Contracts check on the tested tree passed 2474 Python tests (44 skipped) and the pinned native verifiers. Complete Linux backend static (go vet and go build) passed. Signal catalog (323 source signals, zero consumer_needed), product-map parity/current/transition and generated-flow checks passed. Only this evidence record changes that source tree.

## Actual stored result

Tempo trace-ID lookup confirmed all seven spans shown above, with the exact bounded three notification attributes, expected status, service and API resource version. Accepted spans have unset status; failures have error status. No principal/device/message or flow attribution was present.

| Actual query scope | Tempo / Grafana rows |
| --- | ---: |
| All; matching API version; matching API version multiselect | 7 / 7 each |
| Wrong version; wrong producer | 0 / 0 each |
| Selected user, session, flow, operation, outcome, platform or client version | 0 / 0 each |

Panel 94 solo screenshot reviewed at source resolution 1500×850. All seven rows, transport, outcome, reason, status, duration and trace links are legible. The long API SHA is clipped at the right edge of its fixed-width column; the complete exact SHA is independently verified in the Tempo response and remains in the table value. The configuration error and relay acceptance are visually distinct. No count is inferred from sampled data.

Final receipt `.out/issue835-notification-attempt-consumer/runtime.json` SHA-256 `60a186ff80c541aca6db7f7782e578fac8d60edbc3055933546e0e8f211d0ff6`. Screenshot `notification-attempt-panel94.png` SHA-256 `d9823198659c2fe7168f46e054ac54f7defbbfa9afff709f5a6579198160bd15`. The final owned runtime took 77.688s and left zero owned containers, networks or volumes.

## Remaining operational acceptance

The co-located and remote Prometheus configurations currently have no private API or push-relay scrape target; the remote configuration also does not load the notification alert rules. Source-defined metric consumers and actual local exposition therefore leave a separate monitoring-topology and stored-series acceptance gap. Resolve the delivery path and verify actual stored series and alert behavior in an owned environment before considering release. The operational owner must authorize any new production deployment and verify the current candidate in production.

| Acceptance | Result |
| --- | --- |
| Local actual Web Push/relay worker, durable state, native metric exposition, stored trace and Grafana consumer | PASS |
| Real external provider/device push or physical client display | NOT_RUN |
| Stored operational notifications metrics and alert delivery on current remote topology | NOT_RUN |
| Any new production deployment or production Grafana readback | NOT_RUN |

Hosted CI and master merge are tracked separately in the PR and issue.
