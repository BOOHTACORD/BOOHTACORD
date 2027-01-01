# Качество исходящей демонстрации

ID: `screen.publisher.quality`

Описание: При смене FPS клиент Windows пересоздаёт тот же источник с сохранением границ сеанса и отмены. Веб-клиент применяет профиль публикации и масштабирует доступную текстуру 4K для передачи 1080p60.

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

- cmp.flutter.screen\_quality: [clients/flutter/lib/src/features/screen/capture/windows\_frame\_dimensions.dart](../../../../clients/flutter/lib/src/features/screen/capture/windows_frame_dimensions.dart), [clients/flutter/lib/src/features/screen/quality/update.dart](../../../../clients/flutter/lib/src/features/screen/quality/update.dart), [clients/flutter/lib/src/features/screen/quality/capture\_change.dart](../../../../clients/flutter/lib/src/features/screen/quality/capture_change.dart), [clients/flutter/lib/src/features/screen/quality/drain.dart](../../../../clients/flutter/lib/src/features/screen/quality/drain.dart), [clients/flutter/lib/src/features/screen/quality/guard.dart](../../../../clients/flutter/lib/src/features/screen/quality/guard.dart)
- cmp.web.screen\_quality: [clients/web/src/voice/screen\_profile/apply.ts](../../../../clients/web/src/voice/screen_profile/apply.ts), [clients/web/src/voice/screen\_profile/monitor\_scaling/activation.ts](../../../../clients/web/src/voice/screen_profile/monitor_scaling/activation.ts), [clients/web/src/voice/screen\_profile/monitor\_scaling/preference.ts](../../../../clients/web/src/voice/screen_profile/monitor_scaling/preference.ts), [clients/web/src/voice/screen\_profile/monitor\_scaling/session.ts](../../../../clients/web/src/voice/screen_profile/monitor_scaling/session.ts), [clients/web/src/voice/screen\_profile/monitor\_scaling/stream.ts](../../../../clients/web/src/voice/screen_profile/monitor_scaling/stream.ts), [clients/web/src/voice/screen\_publisher/livekit\_port.ts](../../../../clients/web/src/voice/screen_publisher/livekit_port.ts)

## Зависимости функций

- [voice.controls](voice.controls.md)
