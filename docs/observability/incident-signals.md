# Backend incident signals

Import `docker/observability/dashboards/incidents.json` into Grafana and select the private Prometheus datasource. No infrastructure or production change is made by this PR. The existing collector-only scrape (`boohtacord-otel-metrics`, collector 0.161.0) receives mirrored OTel instruments. Private API `/metrics` still exposes the native `voice_platform_*` names. Do not publish that endpoint or database/LiveKit management ports.

## Read freshness before values

Check collector `up`, `time()-timestamp(up)`, then `time()-boohtacord_incident_api_collection_timestamp_seconds`. The API records collection time before export, normally every 15 s. Collector up alone can mean cached API data. Treat collection age >45 s or absent as unknown. Dashboard noValue is `No data / unobserved`; no null-as-zero or `or vector(0)` is used.

`boohtacord_incident_last_attempt_timestamp_seconds`, `last_success_timestamp_seconds`, `last_successful` and `stale` have only fixed operation labels. Exporter `boohtacord_incident_enabled{operation}` distinguishes intentionally disabled (0) from configured (1), without publishing endpoints or credentials. First successful timestamp is absent until success. Failure retains last success, sets latest result 0; stale 1 means no successful attempt or age exceeds probes/workers 45 s, exporters 180 s, other on-demand operations 300 s. An idle relay/on-demand operation can become stale without failure. For collector outage inspect native equivalents locally; exporter failures can only reach the collector once delivery recovers. API collection age continues to expose stopped delivery even while the collector caches earlier result gauges.

Scheduled probes run at startup and every 15 s under runtime shutdown cancellation, each with a 3 s deadline. LiveKit uses the existing private `Ping` ListRooms call, without participant fan-out; storage checks the existing filesystem snapshot and rejects invalid byte ranges. They do not change liveness/ACL or prove media capacity. Final/interim HTTP status, streaming response flushing and real WebSocket behavior are covered by combined middleware wire tests. Storage non-Linux unsupported snapshots report failure, never a healthy zero.

## Route diagnosis and request correlation

Native `voice_platform_api_requests_total` and `voice_platform_api_request_duration_seconds` now label `method,route,status`. Registered ServeMux templates remove the method prefix, for example `/api/v1/channels/{channelID}/messages`; all unmatched URLs collapse to `unmatched`. Method is a standard HTTP enum or `OTHER`; status is 100–599, invalid/panic maps 500. OTel mirrors are `boohtacord_incident_http_requests_total` and `boohtacord_incident_http_duration_seconds_bucket`. Select method/template and compare 5xx rate and histogram p95 without Tempo. A rejected Origin still resolves the registered template before routing. Panic is counted and rethrown. WebSocket duration is connection lifetime, not handshake latency; use existing connection-ready/event-delivery metrics for those incidents.

Copy server `X-Request-ID` from the response. Incoming client values are ignored. The same UUID appears in the safe local `http.request.completed` access event (`request_id`) and HTTP span attribute `request_id`. In Tempo use `{ span.request_id = "<response UUID>" }`; search local JSON access logs for that exact UUID. Neither logs nor the span contain URL/query/body/cookies/credentials. Sampling, exporter outage and deliberately excluded operations can leave no HTTP span. Access logs are local and rotated; there is no centralized logging stack. Request ID is not a Prometheus label.

## Excluded operational paths

All listed paths still bypass HTTP spans and access logs. Safe completion aggregates now use fixed `operation,method,status` on native `voice_platform_operational_requests_total` / `duration_seconds`, mirrored as `boohtacord_incident_operational_requests_total` / `duration_seconds`. These metrics use a fresh background context without a trace/session/request ID. Authentication/rate-limit/Origin denials are counted because observation surrounds the existing middleware. Metrics describe HTTP completion, not semantic content acceptance.

| Path | Fixed operation | Equivalent signal and limits |
| --- | --- | --- |
| `/metrics` | `metrics_scrape` | completion status/latency; current scrape count appears at next scrape, since capture completes after response |
| `/api/v1/health` | `health` | completion status; liveness is unchanged and does not imply dependency readiness |
| `/api/v1/maintenance` | `maintenance` | completion status/latency; no maintenance content logged |
| `/api/v1/maintenance/events` | `maintenance_events` | stream completion status/lifetime; open streams have no completion yet |
| `/api/v1/auth/session` | `session_probe` | status/latency including 401; no identity/cookie/session context |
| `/api/v1/telemetry/traces` | `trace_relay` | completion status/latency and `relay_export` outcome/freshness; existing sanitized relay counters retained |
| `/api/v1/voice/screen-metrics` | `screen_report` | status/latency including rejected reports; existing accepted anonymous QoE metrics retained |
| `/api/v1/voice/rosters/events` | `roster_events` | stream completion status/lifetime; existing roster snapshots/failure stage/RoomService counters cover ongoing work |
| `/internal/media-admission` | `media_admission` | completion status/latency including denied hooks; no tokens/bodies |
| `/internal/livekit/roster` | `roster_hook` | completion status/latency; existing roster/reconciliation signals retained |

## Database and key operation coverage

`voice_platform_database_pool_{acquired,idle,total,max,constructing}` are current native pgxpool statistics. `acquires_pending` measures in-flight attempts including construction; pgxpool does not expose exact waiting-only count. Cumulative `empty_acquires_total`, `empty_acquire_wait_seconds_total` measure successful acquires that waited for release/construction; canceled count is separate. `voice_platform_database_acquires_total{outcome}` and acquire-duration histogram include success/failure/timeout/canceled (context or net timeout), with no SQL, DSN, error string or connection labels. Collector mirrors: `boohtacord_incident_database_pool{stat}` (current gauge), `database_pool_events_total{stat}` (empty/canceled observable counters), `database_pool_empty_acquire_wait_seconds_total`, `database_acquires_pending`, `database_acquires_total`, `database_acquire_duration_seconds_bucket`. Compare acquired/max, pending, acquire p95 and failures; use rate on the cumulative successful empty-acquire wait counter.

With the session partition enabled, the existing pool statistics remain the sum of both partitions. Use `voice_platform_database_partition_connections{partition,state}` to compare `acquired` and `max` separately for the fixed `main` and `session` partitions; a one-connection deployment reports `shared`. The OpenTelemetry equivalent is `boohtacord_incident_database_pool_partition{partition,stat}`. These bounded labels never identify an account or connection. A low aggregate utilization does not rule out a saturated main partition.

`voice_platform_incident_operations_total` / operation-duration histogram and OTel `boohtacord_incident_operations_total` / `operation_duration_seconds_bucket` cover fixed operations:

- `livekit_list_rooms`, `livekit_list_participants`, `livekit_other`, `livekit_remove`: transport latency/outcome; body decode errors are reflected by higher-level snapshot/probe result. Existing SFU/roster counters remain.
- `livekit_probe`, `storage_probe`: scheduled bounded dependency availability/freshness; `livekit_snapshot`, `storage_snapshot`: existing native scrape snapshot calls, on demand.
- `trace_export`, `metric_export`: SDK exporter attempts; `relay_export`: complete collector response/read/decode validation, partial rejection recorded as failure while existing client response semantics remain.
- `lease_notification_worker`, `channel_finalization_worker`, `sfu_revocation_worker`: each background attempt. Existing revocation confirmed/pending/failed counters retained; an expected pending batch is a completed dispatch attempt, not transport failure.
- `realtime_journal`: durable append attempts, including failure; no event kind, recipients, DM or message contents. Existing realtime connection/reconnect/delivery signals retain their roles.

## Operational outcome counters and voice snapshot

The existing native counters have one corresponding cumulative OTLP instrument
with the same bounded labels and values. Grafana panels 28–32 in `incidents.json`
read only `job="boohtacord-otel-metrics"`, with a fresh API collection and fresh
successful Collector scrape for each displayed instance/version. The native
series remain available to authorized operators at private `/metrics`.

| Private API metric | Collector consumer | Interpretation |
| --- | --- | --- |
| `voice_platform_client_update_checks_total` | 28 | Public update policy checks by platform and result. Published policy does not confirm installation. |
| `voice_platform_realtime_reconnect_outcomes_total` | 29 | Server resume outcomes replayed, resync_required and rejected. Client ready and state restoration are separate. |
| `voice_platform_upload_failures_total` | 30 | Bounded attachment failure reason, including expected invalid requests and target unavailable. |
| `voice_platform_voice_sfu_revocations_total` | 31, 32 | Confirmed items and persisted retry events are counted separately from failed dispatch batches. Pending is a retry-event count, not queue depth. |

Never add native and mirrored counts for the same operation. The dashboard uses
per-series rates and retains the instance and version labels. No data remains
unobserved, and a fresh observed zero rate is valid.

The native `voice_platform_voice_participants_active`,
`voice_platform_voice_streams_active`, and `voice_platform_voice_screen_streams_active`
mirror as `boohtacord_incident_livekit_snapshot{stat="participants|streams|screen_streams"}`
when an authorized one-shot private API `/metrics` request runs the full RoomService
snapshot. The existing collector-only deployment does not schedule this scrape.
An operator with existing private API access can perform `GET /metrics` once from
an authorized peer on the deployment network (for example `curl --fail --max-time
10 http://api:8080/metrics` where that private service name resolves). The resource-only
`?view=resources` view does not trigger a RoomService snapshot. Keep the public gateway
blocked and never expose or route the API metrics endpoint to the monitor host.

The snapshot counts and `boohtacord_incident_livekit_snapshot_collected_at_seconds`
are observed together. The marker is absent before an attempt, zero after the latest
attempt failed, and the snapshot completion time after success. The last good raw
counts remain available for diagnosis, but panel 19 in `media-qoe.json` and the stale
client-report alert require the same job, Collector target, API instance and version
to have a positive timestamp no more than 45 seconds old, fresh API delivery and
fresh successful Collector scrape. A valid snapshot of an empty room population
reports measured zero. No snapshot or failed/stale observation is unknown. The
scheduled Ping continues checking dependency availability without participant fan-out.
These are counts of participants and unmuted publications, not viewers or capacity.


## Validation boundary

Focused tests cover bounded route/method/privacy, panic and Origin rejection, server request ID correlation, pool cancellation/stats in both transports, operation freshness, export failure, OTLP payload delivery, dependency deadlines/invalid snapshot rejection, preserved LiveKit/relay/realtime/worker behavior. Pinned Collector 0.161.0 protobuf-to-Prometheus names and dashboard PromQL syntax (Promtool 3.11.2) are verified locally. The guarded saturation integration test runs against the disposable PostgreSQL service in native CI; locally it skips because test database variables are absent. Production dashboard import, live dependency outage and runtime rollback remain NOT_RUN. No APK/Windows build or deployment is included.

## Realtime event delivery stages

Private API metric `voice_platform_realtime_event_stage_seconds` has only two
fixed `stage` values. `before_handler` measures from event `occurred_at` to
entry into the socket event handler, including journal publication and queue
wait; `handler` measures from handler entry through authorization, optional
correlation and a successful WebSocket write. Only successful writes are
observed; neither histogram alone isolates database, network or client time.
Compare counts and traffic before interpreting the distributions. These native
Prometheus metrics require an API scrape; they are not a claim that the OTel
collector or a production dashboard exports them. Production scrape and alert
validation remain NOT_RUN.

## Realtime migration capability claims

`voice_platform_realtime_capability_connections_active` and
`voice_platform_realtime_capability_connections_total` count accepted
**authenticated sockets** with fixed `capability` values `both`, `neither`,
`roster_only`, and `maintenance_only`. They describe the two features claimed
by the connecting client, not its identity, installed version or actual feature
health. Totals include reconnects; do not interpret a socket fraction as the
fraction of installed clients. No capability value grants access. Validate
collector ingestion and scrape freshness in the target environment before
using these signals for release decisions; the version manifest, update-required
experience and compatible cutover remain separate gates.

## Private realtime and media diagnosis

Use an authorized API scrape and verify the target and sample freshness first.
`voice_platform_realtime_connections_active{scope}` counts accepted sockets
in the fixed `public` and `authenticated` scopes. Inspect window increases of
`voice_platform_realtime_connections_total` (accepted sockets, including
reconnects) and `voice_platform_realtime_connections_rejected_total` (admission
quota rejections) separately. Neither counter describes distinct users.
`voice_platform_realtime_connection_ready_seconds` measures server-side time
from acceptance to the authenticated ready response. The histogram count and
bucket rates describe completed observations; use client flow traces for total
recovery and application readiness.
`voice_platform_realtime_event_delivery_seconds` covers successful WebSocket
writes from event occurrence, with client receipt and rendering measured separately.
`voice_platform_realtime_session_revalidation_seconds` measures validation
calls; `voice_platform_realtime_session_revalidation_failures_total` counts
invalid checks, including dependency errors and account mismatch. Compare
windowed counts and durations with dependency and session trace outcomes.

For native RoomService counts, inspect `voice_platform_voice_media_snapshot_success`
first. It is 1 on a valid current scrape and 0 on a failed or invalid snapshot.
At 0 the participant, stream and screen-stream measurements are omitted; at 1
actual empty-room counts can be zero. Treat missing or stale success as unknown.
This scrape-time gauge is independent of the periodic OTLP dependency probe and
its snapshot mirror. Keep the two collection paths separate in diagnosis.
