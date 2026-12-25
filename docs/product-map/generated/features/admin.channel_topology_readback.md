# Обновление списка топологии

ID: `admin.channel_topology_readback`

Описание: Общий допуск явного readback-обновления списка топологии: один синхронный latch между всеми владельцами отклоняет same-task дубликаты до prop-flush, а ограниченное состояние владельца возвращает фокус записанному триггеру только при неизменном выборе, действительно потерянном фокусе и подключённом не disabled триггере.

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

- cmp.web.channel\_topology\_readback: [clients/web/src/channel/topology\_readback.ts](../../../../clients/web/src/channel/topology_readback.ts)
