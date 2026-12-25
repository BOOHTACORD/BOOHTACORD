# Обновление списка устройств

ID: `voice.audio_device_refresh`

Описание: Локальный допуск владельца пайплайна обновления устройств: pending поднимается синхронно до первого loadInput, поэтому same-task дубликаты отклоняются сразу; настоящий devicechange во время pending сливается в один latest follow-up, а stale-гард scanSequence остаётся последним авторитетом результата.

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

- cmp.web.audio\_device\_refresh: [clients/web/src/workspace/audio\_device\_refresh.ts](../../../../clients/web/src/workspace/audio_device_refresh.ts)
