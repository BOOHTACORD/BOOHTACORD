# Восстановление голосового канала

ID: `voice.long_recovery`

Описание: After a long API/LiveKit restart beyond SDK retry limit and the 60-second media credential validity, foreground clients reacquire a fresh authorized lease and automatically rejoin the original voice channel without forcing a transfer. Explicit leave, logout, admin revocation, channel closure or another-device handoff must stop retries.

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

- cmp.backend.voice\_recovery\_intents: [backend/internal/voice/acquire\_voice\_lease/postgres/intent.go](../../../../backend/internal/voice/acquire_voice_lease/postgres/intent.go), [backend/internal/voice/release\_voice\_lease/postgres/intent.go](../../../../backend/internal/voice/release_voice_lease/postgres/intent.go), [backend/internal/database/migrate/migrations/0069\_voice\_recovery\_intents.sql](../../../../backend/internal/database/migrate/migrations/0069_voice_recovery_intents.sql)
- cmp.backend.voice\_recovery\_telemetry: [backend/internal/observability/ingest\_client\_traces/voice\_recovery/attributes.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/attributes.go), [backend/internal/observability/ingest\_client\_traces/voice\_recovery/batch.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/batch.go), [backend/internal/observability/ingest\_client\_traces/voice\_recovery/metrics.go](../../../../backend/internal/observability/ingest_client_traces/voice_recovery/metrics.go)
- cmp.flutter.voice\_recovery: [clients/flutter/lib/src/features/voice/connection\_close/recovery.dart](../../../../clients/flutter/lib/src/features/voice/connection_close/recovery.dart)
- cmp.flutter.voice\_recovery\_admission: [clients/flutter/lib/src/features/voice/admission/join\_user.dart](../../../../clients/flutter/lib/src/features/voice/admission/join_user.dart), [clients/flutter/lib/src/features/voice/admission/ready.dart](../../../../clients/flutter/lib/src/features/voice/admission/ready.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/admission/record\_failure.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/admission/record_failure.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/admission/settle\_intent.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/admission/settle_intent.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/admission/setup\_room.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/admission/setup_room.dart)
- cmp.flutter.voice\_recovery\_close: [clients/flutter/lib/src/features/voice/connection\_close/cancel\_intent.dart](../../../../clients/flutter/lib/src/features/voice/connection_close/cancel_intent.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/connection\_close/cancel\_recovery.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/connection_close/cancel_recovery.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/connection\_close/cleanup.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/connection_close/cleanup.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/connection\_close/dispose\_events.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/connection_close/dispose_events.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/connection\_close/recovery\_complete.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/connection_close/recovery_complete.dart), [clients/flutter/lib/src/features/voice/connection\_close/recovery\_terminal.dart](../../../../clients/flutter/lib/src/features/voice/connection_close/recovery_terminal.dart), [clients/flutter/lib/src/features/voice/connection\_close/release\_for\_recovery.dart](../../../../clients/flutter/lib/src/features/voice/connection_close/release_for_recovery.dart)
- cmp.flutter.voice\_recovery\_leases: [clients/flutter/lib/src/features/voice/leases/credential\_failure.dart](../../../../clients/flutter/lib/src/features/voice/leases/credential_failure.dart), [clients/flutter/lib/src/features/voice/leases/request\_deadline.dart](../../../../clients/flutter/lib/src/features/voice/leases/request_deadline.dart)
- cmp.flutter.voice\_recovery\_state: [clients/flutter/lib/src/features/voice/lifecycle/device\_access\_state.dart](../../../../clients/flutter/lib/src/features/voice/lifecycle/device_access_state.dart), [clients/flutter/lib/src/features/voice/lifecycle/media\_state.dart](../../../../clients/flutter/lib/src/features/voice/lifecycle/media_state.dart), [clients/flutter/lib/src/features/voice/lifecycle/presence\_state.dart](../../../../clients/flutter/lib/src/features/voice/lifecycle/presence_state.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/attempt\_state.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/attempt_state.dart)
- cmp.flutter.voice\_recovery\_telemetry: [clients/flutter/lib/src/features/voice/recovery\_telemetry/reason.dart](../../../../clients/flutter/lib/src/features/voice/recovery_telemetry/reason.dart), [clients/flutter/lib/src/features/voice/recovery\_telemetry/state.dart](../../../../clients/flutter/lib/src/features/voice/recovery_telemetry/state.dart), [clients/flutter/lib/src/features/voice/recovery\_telemetry/submit.dart](../../../../clients/flutter/lib/src/features/voice/recovery_telemetry/submit.dart)
- cmp.observability.voice\_recovery\_dashboard: [docker/observability/fleet/dashboards/voice-recovery.json](../../../../docker/observability/fleet/dashboards/voice-recovery.json)
- cmp.web.browser\_resume\_lifecycle: [clients/web/src/voice/browser\_resume/lifecycle.ts](../../../../clients/web/src/voice/browser_resume/lifecycle.ts), [clients/web/src/voice/browser\_resume/session\_binding.ts](../../../../clients/web/src/voice/browser_resume/session_binding.ts)
- cmp.web.journey\_intervals: [clients/web/src/telemetry/journey\_intervals/runtime.ts](../../../../clients/web/src/telemetry/journey_intervals/runtime.ts)
- cmp.web.screen\_diagnostics\_model: [clients/web/src/voice/screen\_diagnostics.ts](../../../../clients/web/src/voice/screen_diagnostics.ts), [clients/web/src/voice/screen\_sender\_layer\_types.ts](../../../../clients/web/src/voice/screen_sender_layer_types.ts)
- cmp.web.voice\_admission\_cleanup: [clients/web/src/voice/admission\_cleanup/cleanup.ts](../../../../clients/web/src/voice/admission_cleanup/cleanup.ts), [clients/web/src/voice/room\_admission/connect.ts](../../../../clients/web/src/voice/room_admission/connect.ts), [clients/web/src/voice/room\_admission/disconnect.ts](../../../../clients/web/src/voice/room_admission/disconnect.ts)
- cmp.web.voice\_admission\_client: [clients/web/src/voice/admission\_client.ts](../../../../clients/web/src/voice/admission_client.ts)
- cmp.web.voice\_attempt\_owner: [clients/web/src/voice/attempt\_owner/controller.ts](../../../../clients/web/src/voice/attempt_owner/controller.ts)
- cmp.web.voice\_controller\_state: [clients/web/src/voice/controller\_ownership/state.ts](../../../../clients/web/src/voice/controller_ownership/state.ts), [clients/web/src/voice/connection\_state/join\_error.ts](../../../../clients/web/src/voice/connection_state/join_error.ts), [clients/web/src/voice/voice\_session.ts](../../../../clients/web/src/voice/voice_session.ts)
- cmp.web.voice\_media\_binding: [clients/web/src/voice/connection\_state/media.ts](../../../../clients/web/src/voice/connection_state/media.ts), [clients/web/src/voice/connection\_state/processing.ts](../../../../clients/web/src/voice/connection_state/processing.ts), [clients/web/src/voice/connection\_state/stats.ts](../../../../clients/web/src/voice/connection_state/stats.ts)
- cmp.web.voice\_recovery: [clients/web/src/voice/connection\_state/store.ts](../../../../clients/web/src/voice/connection_state/store.ts)
- cmp.web.voice\_recovery\_attempt: [clients/web/src/voice/connection\_state/recovery\_attempt.ts](../../../../clients/web/src/voice/connection_state/recovery_attempt.ts)
- cmp.web.voice\_recovery\_http: [clients/web/src/voice/room\_admission/cancel\_intent.ts](../../../../clients/web/src/voice/room_admission/cancel_intent.ts), [clients/web/src/voice/room\_admission/request\_deadline.ts](../../../../clients/web/src/voice/room_admission/request_deadline.ts)
- cmp.web.voice\_recovery\_state: [clients/web/src/voice/connection\_state/recovery.ts](../../../../clients/web/src/voice/connection_state/recovery.ts), [clients/web/src/voice/disconnect\_notice/state.ts](../../../../clients/web/src/voice/disconnect_notice/state.ts), [clients/web/src/voice/disconnect\_recovery\_reason.ts](../../../../clients/web/src/voice/disconnect_recovery_reason.ts), [clients/web/src/voice/voice\_lease\_revocation\_reason.ts](../../../../clients/web/src/voice/voice_lease_revocation_reason.ts)
- cmp.web.voice\_recovery\_telemetry: [clients/web/src/voice/recovery\_telemetry/reason.ts](../../../../clients/web/src/voice/recovery_telemetry/reason.ts), [clients/web/src/voice/recovery\_telemetry/state.ts](../../../../clients/web/src/voice/recovery_telemetry/state.ts), [clients/web/src/voice/recovery\_telemetry/submit.ts](../../../../clients/web/src/voice/recovery_telemetry/submit.ts)
- cmp.web.voice\_rejoin\_fixtures: [clients/web/src/voice/room\_admission/session\_fixture.ts](../../../../clients/web/src/voice/room_admission/session_fixture.ts), [clients/web/src/voice/connection\_state/join\_fixture.ts](../../../../clients/web/src/voice/connection_state/join_fixture.ts)
- cmp.web.voice\_signal\_rejoin: [clients/web/src/voice/room\_admission/establish.ts](../../../../clients/web/src/voice/room_admission/establish.ts), [clients/web/src/voice/room\_admission/intent.ts](../../../../clients/web/src/voice/room_admission/intent.ts), [clients/web/src/voice/room\_admission/defaults.ts](../../../../clients/web/src/voice/room_admission/defaults.ts), [clients/web/src/voice/room\_admission/admission\_context.ts](../../../../clients/web/src/voice/room_admission/admission_context.ts)

## Связи компонентов

- cmp.flutter.voice\_recovery\_admission → cmp.flutter.voice\_recovery\_leases (зависит от)
- cmp.flutter.voice\_recovery\_close → cmp.flutter.voice\_recovery\_leases (зависит от)
- cmp.flutter.voice\_recovery\_close → cmp.flutter.voice\_recovery\_state (зависит от)
- cmp.flutter.voice\_recovery\_leases → cmp.backend.voice\_recovery\_intents (зависит от)
- cmp.flutter.voice\_recovery\_telemetry → cmp.backend.voice\_recovery\_telemetry (зависит от)
- cmp.observability.voice\_recovery\_dashboard → cmp.backend.voice\_recovery\_telemetry (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.journey\_intervals (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.screen\_diagnostics\_model (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_admission\_client (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_controller\_state (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_media\_binding (зависит от)
- cmp.web.voice\_attempt\_owner → cmp.web.voice\_recovery\_state (зависит от)
- cmp.web.voice\_controller\_state → cmp.web.voice\_admission\_client (зависит от)
- cmp.web.voice\_media\_binding → cmp.web.screen\_diagnostics\_model (зависит от)
- cmp.web.voice\_recovery\_attempt → cmp.web.voice\_recovery\_http (зависит от)
- cmp.web.voice\_recovery\_http → cmp.backend.voice\_recovery\_intents (зависит от)
- cmp.web.voice\_recovery\_http → cmp.web.voice\_admission\_client (зависит от)
- cmp.web.voice\_recovery\_state → cmp.web.voice\_recovery\_telemetry (зависит от)
- cmp.web.voice\_recovery\_telemetry → cmp.backend.voice\_recovery\_telemetry (зависит от)
- cmp.web.voice\_signal\_rejoin → cmp.web.voice\_admission\_cleanup (зависит от)
