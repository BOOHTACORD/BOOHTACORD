# Ownership of voice admission and cancellation

ID: `voice.attempt_ownership`

Описание: One voice-attempt owner per client; cancellation and stale completions cannot publish or close a successor Room, leak its lease or bypass server ACL.

[← Матрица](../index.md)

## Платформы

| Платформа | Исходники | Релиз | Runtime |
| --- | --- | --- | --- |
| web | UNKNOWN | UNKNOWN | NOT\_RUN |
| windows | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| macos | UNKNOWN | UNKNOWN | NOT\_VERIFIED |
| android | UNKNOWN | UNKNOWN | NOT\_RUN |
| ios | UNKNOWN | UNKNOWN | NOT\_RUN |

## Компоненты

- cmp.backend.voice\_recovery\_telemetry: [backend/internal/observability/ingest\_client\_traces/voice\_recovery/attributes.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/attributes.go), [backend/internal/observability/ingest\_client\_traces/voice\_recovery/batch.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/batch.go), [backend/internal/observability/ingest\_client\_traces/voice\_recovery/metrics.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/metrics.go)
- cmp.flutter.voice\_attempt\_owner: [clients/flutter/lib/src/features/voice/attempt\_owner/controller.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/controller.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/attempt\_state.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/attempt_state.dart)
- cmp.flutter.voice\_controller: [clients/flutter/lib/src/features/voice/lifecycle/controller.dart](../../../../clients/flutter/lib/src/features/voice/lifecycle/controller.dart)
- cmp.web.journey\_intervals: [clients/web/src/telemetry/journey\_intervals/runtime.ts](../../../../clients/web/src/telemetry/journey_intervals/runtime.ts)
- cmp.web.screen\_diagnostics\_model: [clients/web/src/voice/screen\_diagnostics.ts](../../../../clients/web/src/voice/screen_diagnostics.ts), [clients/web/src/voice/screen\_sender\_layer\_types.ts](../../../../clients/web/src/voice/screen_sender_layer_types.ts)
- cmp.web.voice\_admission\_client: [clients/web/src/voice/admission\_client.ts](../../../../clients/web/src/voice/admission_client.ts)
- cmp.web.voice\_attempt\_owner: [clients/web/src/voice/attempt\_owner/controller.ts](../../../../clients/web/src/voice/attempt_owner/controller.ts)
- cmp.web.voice\_connection\_compat: [clients/web/src/voice/connection\_lifecycle.ts](../../../../clients/web/src/voice/connection_lifecycle.ts)
- cmp.web.voice\_controller\_state: [clients/web/src/voice/controller\_ownership/state.ts](../../../../clients/web/src/voice/controller_ownership/state.ts), [clients/web/src/voice/connection\_state/join\_error.ts](../../../../clients/web/src/voice/connection_state/join_error.ts), [clients/web/src/voice/voice\_session.ts](../../../../clients/web/src/voice/voice_session.ts)
- cmp.web.voice\_media\_binding: [clients/web/src/voice/connection\_state/media.ts](../../../../clients/web/src/voice/connection_state/media.ts), [clients/web/src/voice/connection\_state/processing.ts](../../../../clients/web/src/voice/connection_state/processing.ts), [clients/web/src/voice/connection\_state/stats.ts](../../../../clients/web/src/voice/connection_state/stats.ts)
- cmp.web.voice\_recovery\_state: [clients/web/src/voice/connection\_state/recovery.ts](../../../../clients/web/src/voice/connection_state/recovery.ts), [clients/web/src/voice/disconnect\_notice/state.ts](../../../../clients/web/src/voice/disconnect_notice/state.ts), [clients/web/src/voice/disconnect\_recovery\_reason.ts](../../../../clients/web/src/voice/disconnect_recovery_reason.ts), [clients/web/src/voice/voice\_lease\_revocation\_reason.ts](../../../../clients/web/src/voice/voice_lease_revocation_reason.ts)
- cmp.web.voice\_recovery\_telemetry: [clients/web/src/voice/recovery\_telemetry/reason.ts](../../../../clients/web/src/voice/recovery_telemetry/reason.ts), [clients/web/src/voice/recovery\_telemetry/state.ts](../../../../clients/web/src/voice/recovery_telemetry/state.ts), [clients/web/src/voice/recovery\_telemetry/submit.ts](../../../../clients/web/src/voice/recovery_telemetry/submit.ts)

## Зависимости функций

- [voice.controls](voice.controls.md)
- [voice.long\_recovery](voice.long_recovery.md)

## Связи компонентов

- cmp.web.voice\_attempt\_owner → cmp.web.journey\_intervals (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.screen\_diagnostics\_model (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_admission\_client (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_controller\_state (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_media\_binding (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_recovery\_state (зависит от)
- cmp.web.voice\_connection\_compat → cmp.web.voice\_attempt\_owner (зависит от)
- cmp.web.voice\_controller\_state → cmp.web.voice\_admission\_client (зависит от)
- cmp.web.voice\_media\_binding → cmp.web.screen\_diagnostics\_model (зависит от)
- cmp.web.voice\_recovery\_state → cmp.web.voice\_recovery\_telemetry (зависит от)
- cmp.web.voice\_recovery\_telemetry → cmp.backend.voice\_recovery\_telemetry (зависит от)
