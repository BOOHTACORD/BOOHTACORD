# Локальная запись голосового канала в Windows

ID: `voice.windows_local_recording`

Описание: Запланированная запись микрофонных дорожек текущего канала и локальный таймлайн говорящих.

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

- cmp.flutter.voice\_attempt\_owner: [clients/flutter/lib/src/features/voice/attempt\_owner/controller.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/controller.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/attempt\_state.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/attempt_state.dart)
- cmp.windows.voice\_recording\_contract: [docs/adr/ADR-036-windows-local-voice-recording.md](../../../../docs/adr/ADR-036-windows-local-voice-recording.md)

## Зависимости функций

- [voice.controls](voice.controls.md)
- [voice.long\_recovery](voice.long_recovery.md)

## Связи компонентов

- cmp.windows.voice\_recording\_contract → cmp.flutter.voice\_attempt\_owner (зависит от)
