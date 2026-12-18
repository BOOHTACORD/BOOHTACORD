# Результаты действий

ID: `telemetry.action.outcomes`

Описание: Successful unscoped presence polling is quiet; errors, real transitions, timeout/cancelled outcomes and account-generation ownership remain observable without message/media contents.

[← Матрица](../index.md)

## Платформы

| Платформа | Исходники | Релиз | Runtime |
| --- | --- | --- | --- |
| web | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| windows | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| macos | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| android | UNKNOWN | UNKNOWN | NOT\_RUN |
| ios | UNKNOWN | UNKNOWN | NOT\_RUN |

## Компоненты

- cmp.backend.request\_flow\_client\_binding: [backend/internal/observability/bind\_flow/request.go](../../../../backend/internal/observability/bind_flow/request.go), [backend/internal/observability/flow\_stage/request.go](../../../../backend/internal/observability/flow_stage/request.go)
- cmp.backend.trace\_central\_enrichment: [backend/internal/observability/ingest\_client\_traces/enrich\_central/attributes.go](../../../../backend/internal/observability/ingest_client_traces/enrich_central/attributes.go)
- cmp.backend.trace\_collector\_destination: [backend/internal/observability/ingest\_client\_traces/collector\_destination/config.go](../../../../backend/internal/observability/ingest_client_traces/collector_destination/config.go)
- cmp.flutter.tracing: [clients/flutter/lib/src/services/tracing\_http\_client.dart](../../../../clients/flutter/lib/src/services/tracing_http_client.dart)
- cmp.web.journey\_intervals: [clients/web/src/telemetry/journey\_intervals/runtime.ts](../../../../clients/web/src/telemetry/journey_intervals/runtime.ts)
- cmp.web.tracing: [clients/web/src/telemetry/client\_tracing.ts](../../../../clients/web/src/telemetry/client_tracing.ts)
