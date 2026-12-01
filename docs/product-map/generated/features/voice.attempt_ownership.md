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

- cmp.flutter.voice\_attempt\_owner: [clients/flutter/lib/src/features/voice/attempt\_owner/controller.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/controller.dart), [clients/flutter/lib/src/features/voice/attempt\_owner/attempt\_state.dart](../../../../clients/flutter/lib/src/features/voice/attempt_owner/attempt_state.dart)
- cmp.flutter.voice\_controller: [clients/flutter/lib/src/features/voice/lifecycle/controller.dart](../../../../clients/flutter/lib/src/features/voice/lifecycle/controller.dart)
- cmp.web.voice\_attempt\_owner: [clients/web/src/voice/attempt\_owner/controller.ts](../../../../clients/web/src/voice/attempt_owner/controller.ts)

## Зависимости функций

- [voice.controls](voice.controls.md)
- [voice.long\_recovery](voice.long_recovery.md)
