# Isolated user-flow runtime

Reuses the existing observability Compose and existing browser/Flutter harness.
Go/Node/Flutter/Dart versions: tools/toolchains.json and native lock files.
Collector 0.161.0, Tempo 2.10.3, PostgreSQL 17.6, LiveKit 1.13.7 are pinned.
Synthetic accounts/media only. Capture `git rev-parse HEAD` before each run.
Do not set these variables to production. No release build or deployment required.

## Services

From repository root, with a working local Docker engine:

```sh
docker compose -p boohtacord-tracing-qa -f docker/observability/compose.yaml -f tools/qa/tracing_flow/compose.qa.yaml up -d collector tempo postgres livekit
```

Only start named services. Compose limits RAM/CPU and log growth. Stop after QA;
do not delete unrelated containers, volumes or the Docker/WSL engine.
Default ports bind loopback. For Windows → WSL set TRACE_QA_HOST to the private WSL
address in the WSL environment; use the same isolated namespace/overlay. Keep WSL
alive during the run. If needed, `forward_db.py PRIVATE_WSL_IP --seconds 900` creates
a bounded Windows loopback bridge for the database fixture's loopback guard.

## Runtime environment

Set (replace only QA_HOST, use 127.0.0.1 for a native local engine):

```text
TRACE_QA_COLLECTOR_URL=http://QA_HOST:14318
TRACE_QA_COLLECTOR_METRICS_URL=http://QA_HOST:18889
TRACE_QA_TEMPO_URL=http://QA_HOST:13200
TRACE_QA_SFU_URL=http://QA_HOST:17880
VOICE_PLATFORM_TEST_DATABASE_URL=postgres://trace_qa:synthetic-qa-only@127.0.0.1:15432/trace_qa?sslmode=disable
TEST_DATABASE_URL=<same synthetic DSN>
TRACE_QA_BROWSER=1
TRACE_QA_NATIVE=1
TRACE_QA_FLUTTER_BIN=<installed pinned Flutter executable>
```

With the bridge, use port 15433 in both DSNs. The fixtures create and drop isolated
schemas. Browser test lasts about 125 seconds: do not edit Web source during Vite HMR.

From backend:

```sh
go test -tags tracing_runtime ./internal/observability/ingest_client_traces -run 'TestRuntimeRelay|TestRelayHealth|TestBrowserComponents|TestNativeSDK' -v
go test -count=1 -tags tracing_runtime ./internal/voice/kick_voice_participant/postgres -run 'TestCommittedCause|TestFailedTransaction|TestDurableWorkerRetry|TestStoredWorkerGraph|TestWorkerProcessRestart' -v
go test ./internal/realtime/connect_session ./internal/realtime/replay_event/postgres -v
```

With an owned loopback PostgreSQL and Collector, the notification worker
acceptance uses `TRACE_QA_NOTIFICATION_RUNTIME=1`, `APP_VERSION=<source SHA>`
and the private endpoint variables above. Run:

```sh
go test -count=1 -tags tracing_runtime ./internal/notifications/web_push ./internal/notifications/relay_sender -run '^TestRuntimeNotificationWorker' -v
```

The tests use the actual planner, PostgreSQL delivery state, worker, Web Push
SDK, pinned HTTPS transport and mobile relay pairing/receipt code. Providers
and relay HTTP are owned TLS fixtures; no real provider/device credentials or
OS display claim. They export the actual attempt spans through the production
tracing provider for subsequent Tempo and Grafana panel 94 readback.

Go launches the actual SDK runtimes and the production relay handler. Synthetic
principal injection isolates telemetry; it does not test production login cookies.
Web uses actual Vue message components but synthetic business API responses/video.
Flutter uses the native test engine and actual SDK/frame observer, not a packaged
Windows/Android app. SFU confirms participant absence, not physical peer silence.

On Windows, `TestNativeSDKExportsDesktopUpdateToTempo` exercises the existing
desktop update coordinator with an owned package fixture and an injected native
apply failure. It checks all five emitted phase records, running client and
target versions, and bounded failure reason against stored Tempo. The private
relay uses a synthetic authenticated principal. Installed package application,
restart and physical-device acceptance require separate evidence.

The restart test uses two independent test processes with the production
dispatcher. Allow the real 15-second database retry delay. The first call
receives an injected 503. The second calls the pinned LiveKit API. Set
`TRACE_QA_GRAFANA_URL` as below to require both direct Tempo (source 0) and
Grafana (source 1) readback for the command and both linked attempts.
A skipped runtime test is not a pass.

For a bounded Tempo outage: stop only `tempo`, run TestRuntimeRelay with
TRACE_QA_EXPECT_TEMPO_OUTAGE=1, wait for its unavailable observation, start `tempo`
within 20 seconds. The test requires accepted data to become queryable within 30s.
Set that flag only during this scenario. Collector retry horizon is 30 seconds.

For actual Collector outage: stop only `collector`, set
TRACE_QA_EXPECT_COLLECTOR_OUTAGE=1 and run `go test -tags tracing_runtime ./internal/observability/ingest_client_traces -run TestActualCollectorOutageReturnsBoundedUnavailable`.
It requires the actual endpoint to be unavailable and relay 503 within four seconds,
with no acceptance receipt. Start `collector` again and rerun TestRuntimeRelay.
This combines with client retry/queue tests; it does not prove physical media quality.

From root:

```sh
python tools/qa/trace_queries/check_trace_queries.py "$TRACE_QA_TEMPO_URL" docker/observability/dashboards/traces.json
docker compose -p boohtacord-tracing-qa -f docker/observability/compose.yaml -f tools/qa/tracing_flow/compose.qa.yaml stop collector tempo postgres livekit
```

Optionally start the existing `prometheus` service (pinned by the base Compose),
then run `check_metric_queries.py http://127.0.0.1:9091 docker/observability/dashboards/traces.json`
from the Docker host. With WSL, execute the Python command inside that distribution.
Wait at least one 15s scrape after TestRelayHealth. Stop this owned service after QA.
This verifies test-stack PromQL, not production Grafana datasource ACL or transformations.

For isolated Grafana tests, `grafana-datasources.qa.yaml` defines synthetic Tempo
and Prometheus endpoints and a bounded 24-hour Tempo tag lookup. Mount it only
into a disposable QA Grafana with the local dashboard and Compose network. Check
tag resource requests include `start` and `end`, and test multiple time ranges
with fresh synthetic traces. Empty data remains unknown; this fixture does not
describe or alter production datasource provisioning or credentials.

Record PASS/FAIL/NOT_RUN separately for each matrix row. Units/mock exporter results
cannot close device, production Grafana, full voice/media or load acceptance gates.

## Browser records through Grafana

For the optional browser readback, provision the two files above in a fresh
Grafana on the isolated Compose network. Bind only an explicit loopback port,
grant a disposable anonymous Viewer access to those QA sources, and set
`TRACE_QA_GRAFANA_URL=http://127.0.0.1:24300` in the Go test environment.
Do not use production URLs, cookies or credentials. Start with an empty store.

With the browser profile above and dependencies installed, run from backend

```sh
go test -count=1 -tags tracing_runtime ./internal/observability/ingest_client_traces -run '^TestBrowserComponents' -v
```

Look for `grafanaChecks` in addition to the passing browser test. Two reads
check the dashboard and Tempo datasource. The rest fetch each browser record
through Grafana by trace ID and require the expected visit, flow, attempt and
outcome on one span. Unset the variable to retain direct Tempo checks only.
Run `npm test -- tests/tracing_flow` from clients/web for negative controls.
Remove only the disposable stack created for this run.

[Authenticated voice removal through Grafana](../../../evidence/observability/2026-12-11-issue662-authenticated-kick.md) and [two-client screen sharing](../../../evidence/observability/2026-12-11-issue662-screen-media.md) run on disposable LiveKit.
[Login and two-client message delivery](../../../evidence/observability/2026-12-11-issue662-message-delivery.md) and [WebSocket recovery during Collector loss](../../../evidence/observability/2026-12-11-issue662-realtime-recovery.md) use the same local stack.
See [viewer voice recovery during screen sharing](../../../evidence/observability/2026-12-11-issue662-voice-reconnect.md) for controlled LiveKit transport loss.
See [Tempo outage and export retry](../../../evidence/observability/2026-12-11-issue662-tempo-outage.md) for chat replay during a brief pause of the owned Tempo process.
See [trace rate limiting and chat recovery](../../../evidence/observability/2026-12-11-issue662-telemetry-429.md) for a bounded loopback HTTP 429 and export-health check.
