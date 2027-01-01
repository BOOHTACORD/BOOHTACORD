# Фоновые адресные уведомления

ID: `notifications.addressed_background_v1`

Описание: Account consent and per-device opt-in stay separate; resolve an addressed message with current ACL, suppress duplicates, and never auto-read or join voice.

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

- cmp.android.push\_driver: [clients/flutter/lib/src/features/notifications/mobile\_driver/firebase\_driver.dart](../../../../clients/flutter/lib/src/features/notifications/mobile_driver/firebase_driver.dart)
- cmp.backend.notification\_observation: [backend/internal/app/runtime/notifications.go](../../../../backend/internal/app/runtime/notifications.go), [backend/internal/notifications/observe\_delivery/collector.go](../../../../backend/internal/notifications/observe_delivery/collector.go), [backend/internal/notifications/observe\_delivery/collector\_export.go](../../../../backend/internal/notifications/observe_delivery/collector_export.go), [backend/internal/notifications/observe\_delivery/runtime.go](../../../../backend/internal/notifications/observe_delivery/runtime.go), [backend/internal/notifications/observe\_delivery/runtime\_export.go](../../../../backend/internal/notifications/observe_delivery/runtime_export.go), [backend/internal/notifications/observe\_delivery/attempt.go](../../../../backend/internal/notifications/observe_delivery/attempt.go), [backend/internal/notifications/test\_scenario/metric\_query.go](../../../../backend/internal/notifications/test_scenario/metric_query.go), [backend/internal/notifications/test\_scenario/metric\_runtime.go](../../../../backend/internal/notifications/test_scenario/metric_runtime.go)
- cmp.flutter.push\_lifecycle: [clients/flutter/lib/src/features/notifications/mobile\_driver/firebase\_source.dart](../../../../clients/flutter/lib/src/features/notifications/mobile_driver/firebase_source.dart), [clients/flutter/lib/src/features/notifications/remote\_lifecycle/tap.dart](../../../../clients/flutter/lib/src/features/notifications/remote_lifecycle/tap.dart), [clients/flutter/lib/src/features/notifications/mobile\_driver/initialize.dart](../../../../clients/flutter/lib/src/features/notifications/mobile_driver/initialize.dart)
- cmp.ios.push\_adapter: [clients/flutter/ios/Runner/notifications/PushSupport.swift](../../../../clients/flutter/ios/Runner/notifications/PushSupport.swift)
- cmp.observability.notification\_dashboard: [docker/observability/dashboards/notifications.json](../../../../docker/observability/dashboards/notifications.json), [docker/observability/notification-alerts.yaml](../../../../docker/observability/notification-alerts.yaml), [docker/observability/notification-relay-alerts.yaml](../../../../docker/observability/notification-relay-alerts.yaml)
- cmp.web.notification\_preference\_state: [clients/web/src/notification/server\_preferences/state.ts](../../../../clients/web/src/notification/server_preferences/state.ts)
- cmp.web.notification\_settings: [clients/web/src/notification/NotificationSettings.vue](../../../../clients/web/src/notification/NotificationSettings.vue)

## Связи компонентов

- cmp.observability.notification\_dashboard → cmp.backend.notification\_observation (зависит от)
