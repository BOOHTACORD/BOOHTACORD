# Восстановление realtime

ID: `realtime.recovery`

Описание: Apply durable hints in order before cursor acknowledgement; expire cursor into full snapshots; ready alone resets bounded jitter retry.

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

- cmp.backend.session\_revalidation: [backend/internal/realtime/connect\_session/session\_monitor.go](../../../../backend/internal/realtime/connect_session/session_monitor.go), [backend/internal/realtime/connect\_session/session\_monitor\_spread.go](../../../../backend/internal/realtime/connect_session/session_monitor_spread.go)
- cmp.flutter.connection\_status: [clients/flutter/lib/src/screens/workspace\_ui/connection\_status/sidebar\_status.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/connection_status/sidebar_status.dart), [clients/flutter/lib/src/screens/workspace\_ui/connection\_status/status\_card.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/connection_status/status_card.dart), [clients/flutter/lib/src/screens/workspace\_ui/connection\_status/status\_row.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/connection_status/status_row.dart)
- cmp.flutter.realtime: [clients/flutter/lib/src/features/realtime/lifecycle/controller.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/controller.dart)
- cmp.flutter.realtime\_attempt\_telemetry: [clients/flutter/lib/src/features/realtime/lifecycle/telemetry/attempt.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/telemetry/attempt.dart), [clients/flutter/lib/src/features/realtime/lifecycle/telemetry/recovery\_duration.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/telemetry/recovery_duration.dart)
- cmp.flutter.realtime\_event\_validation: [clients/flutter/lib/src/features/realtime/lifecycle/event\_validation/maintenance\_payload.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/event_validation/maintenance_payload.dart), [clients/flutter/lib/src/features/realtime/lifecycle/event\_validation/new\_envelope.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/event_validation/new_envelope.dart), [clients/flutter/lib/src/features/realtime/lifecycle/event\_validation/resync\_payload.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/event_validation/resync_payload.dart), [clients/flutter/lib/src/features/realtime/lifecycle/event\_validation/roster\_payload.dart](../../../../clients/flutter/lib/src/features/realtime/lifecycle/event_validation/roster_payload.dart)
- cmp.web.chat\_social\_hints: [clients/web/src/conversation/reactions/hints.ts](../../../../clients/web/src/conversation/reactions/hints.ts)
- cmp.web.protected\_recovery: [clients/web/src/workspace/workspace\_realtime.ts](../../../../clients/web/src/workspace/workspace_realtime.ts), [clients/web/src/workspace/protected\_refresh/scope.ts](../../../../clients/web/src/workspace/protected_refresh/scope.ts), [clients/web/src/workspace/protected\_refresh/gate.ts](../../../../clients/web/src/workspace/protected_refresh/gate.ts), [clients/web/src/workspace/protected\_refresh/stores.ts](../../../../clients/web/src/workspace/protected_refresh/stores.ts), [clients/web/src/workspace/protected\_refresh/types.ts](../../../../clients/web/src/workspace/protected_refresh/types.ts), [clients/web/src/channel/topology\_store.ts](../../../../clients/web/src/channel/topology_store.ts)
- cmp.web.realtime\_connection\_lifecycle: [clients/web/src/realtime/connection\_lifecycle/controller.ts](../../../../clients/web/src/realtime/connection_lifecycle/controller.ts), [clients/web/src/realtime/connection\_lifecycle/session\_recovery.ts](../../../../clients/web/src/realtime/connection_lifecycle/session_recovery.ts), [clients/web/src/realtime/connection\_lifecycle/attempt\_flow.ts](../../../../clients/web/src/realtime/connection_lifecycle/attempt_flow.ts), [clients/web/src/realtime/connection\_lifecycle/delivery\_failure.ts](../../../../clients/web/src/realtime/connection_lifecycle/delivery_failure.ts), [clients/web/src/realtime/connection\_lifecycle/socket\_envelope.ts](../../../../clients/web/src/realtime/connection_lifecycle/socket_envelope.ts), [clients/web/src/realtime/realtime\_event\_delivery.ts](../../../../clients/web/src/realtime/realtime_event_delivery.ts)
- cmp.web.realtime\_store: [clients/web/src/realtime/realtime\_store.ts](../../../../clients/web/src/realtime/realtime_store.ts)

## Связи компонентов

- cmp.web.protected\_recovery → cmp.web.realtime\_store (зависит от)
- cmp.web.realtime\_connection\_lifecycle → cmp.web.chat\_social\_hints (зависит от)
- cmp.web.realtime\_store → cmp.web.realtime\_connection\_lifecycle (зависит от)
