# Управление разделами

ID: `admin.category_management`

Описание: Состояние и lifecycle команд управления разделами: локальное состояние владельца \(черновик создания, мутационные ворота, локальная пара feedback и производный busy-гейт\) и lifecycle удаления пустого раздела с синхронным допуском подтверждения, инвалидацией устаревшего подтверждения при смене цели, счёта, списка или ревизии и точным подтверждённым DELETE.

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

- cmp.web.category\_commands: [clients/web/src/channel/category\_command\_state.ts](../../../../clients/web/src/channel/category_command_state.ts), [clients/web/src/channel/category\_delete\_command.ts](../../../../clients/web/src/channel/category_delete_command.ts)
