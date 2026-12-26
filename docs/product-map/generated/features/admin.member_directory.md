# Управление участниками

ID: `admin.member_directory`

Описание: Листья владельца каталога участников: синхронные per-account ворота команд save и reset, собственная команда явного refresh с возвратом фокуса, домен фильтров \(три черновика, производимые видимые строки и локальный сброс без запроса\), сопоставление ошибок запросов каталога в пользовательские сообщения и per-account обратная связь команд save и reset, независимая от слотов каталога: у save — ворота неподтверждённого исхода до авторитетного чтения, у reset — сохраняемое ограждение неподтверждённого исхода, которое ни одно чтение не разрешает, с явным подтверждённым восстановлением.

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

- cmp.flutter.member\_access\_drafts: [clients/flutter/lib/src/screens/admin\_ui/account\_draft/actions.dart](../../../../clients/flutter/lib/src/screens/admin_ui/account_draft/actions.dart), [clients/flutter/lib/src/screens/admin\_ui/account\_draft/controls.dart](../../../../clients/flutter/lib/src/screens/admin_ui/account_draft/controls.dart), [clients/flutter/lib/src/screens/admin\_ui/account\_draft/leave.dart](../../../../clients/flutter/lib/src/screens/admin_ui/account_draft/leave.dart)
- cmp.web.member\_directory\_commands: [clients/web/src/admin/members/admin\_member\_request\_message.ts](../../../../clients/web/src/admin/members/admin_member_request_message.ts), [clients/web/src/admin/members/member\_command\_state.ts](../../../../clients/web/src/admin/members/member_command_state.ts), [clients/web/src/admin/members/member\_filters.ts](../../../../clients/web/src/admin/members/member_filters.ts), [clients/web/src/admin/members/member\_reset\_feedback.ts](../../../../clients/web/src/admin/members/member_reset_feedback.ts), [clients/web/src/admin/members/member\_save\_feedback.ts](../../../../clients/web/src/admin/members/member_save_feedback.ts)
