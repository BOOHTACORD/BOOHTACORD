# Проверка динамика

ID: `voice.speaker_check`

Описание: Локальный допуск владельца одного сигнала проверки динамика: busy поднимается синхронно до первого await, поэтому same-task дубликаты отклоняются сразу; выбранный output снимается при допуске, статусы пишутся только для допущенного поколения, а фокус возвращается допущенному прогону только при действительно потерянном фокусе и подключённом триггере.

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

- cmp.web.speaker\_check: [clients/web/src/voice/speaker\_check/action.ts](../../../../clients/web/src/voice/speaker_check/action.ts)
