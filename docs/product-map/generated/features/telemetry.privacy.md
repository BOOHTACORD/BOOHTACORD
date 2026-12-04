# Конфиденциальность диагностики

ID: `telemetry.privacy`

Описание: Opt-in diagnostic delivery has scoped installation identity; secrets and message/media contents are excluded.

[← Матрица](../index.md)

## Платформы

| Платформа | Исходники | Релиз | Runtime |
| --- | --- | --- | --- |
| web | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| windows | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| macos | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| android | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| ios | UNKNOWN | UNKNOWN | NOT\_VERIFIED |

## Компоненты

- cmp.backend.trace\_central\_enrichment: [backend/internal/observability/ingest\_client\_traces/enrich\_central/attributes.go](../../../../backend/internal/observability/ingest_client_traces/enrich_central/attributes.go)
- cmp.backend.trace\_collector\_destination: [backend/internal/observability/ingest\_client\_traces/collector\_destination/config.go](../../../../backend/internal/observability/ingest_client_traces/collector_destination/config.go)
- cmp.flutter.telemetry\_api: [clients/flutter/lib/src/features/admin/telemetry/api.dart](../../../../clients/flutter/lib/src/features/admin/telemetry/api.dart)
- cmp.web.telemetry\_client: [clients/web/src/admin/telemetry/client.ts](../../../../clients/web/src/admin/telemetry/client.ts)
- cmp.web.telemetry\_request\_filter: [clients/web/src/telemetry/request\_filter.ts](../../../../clients/web/src/telemetry/request_filter.ts)
