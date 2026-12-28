# Удаление разделов, архивация и закрытие голосового канала

ID: `admin.topology_remove_feedback`

Описание: Лист обратной связи деструктивной семьи топологии участника — удаление пустого раздела, архивация текстового канала и закрытие голосового канала через один общий подтверждённый поток: один синхронный допуск на все три команды, поэтому дублирующий триггер никогда не меняет метку удерживаемого диалога подтверждения и не создаёт запрос; после подтверждения #952 владелец заново сверяет цель, аккаунт и ревизию, а удержание диалога отменяется при утрате актуальности цели; каждая попытка фиксирует неизменяемую идентичность \(аккаунт, тип, цель, nonce\) до отправки, один nonce на пару аккаунт+цель; смена аккаунта или цели повышает поколение, поэтому поздний исход никогда не достигается в новый контекст и не представляется там, но хранит ворота для своего происхождения — возврат к воротам переиздаёт их, а не слепое дублирование; неподтверждённый исход \(обрыв транспорта, таймаут, прочий 5xx\) воротит только свою пару аккаунт+цель, триггер воротной цели неактивен \(синтетическая активация не создаёт ни подтверждения, ни запроса\), и предлагаются два явных пути: «Проверить результат команды» — авторитетное чтение расписки этого актора \(GET /api/v1/topology-commands/{clientRequestID}: 200, совпадающий по актору/nonce/цели, подтверждает исход без повторной мутации, расписка с чужой целью никогда не доказывает попытку, 404 никогда не доказывает неисполнение — транзакция может быть ещё в пути — и разблокирует повтор\), и «Повторить ту же команду» — явный повтор той же команды с тем же nonce только за свежим явным подтверждением текущей цели, аккаунта и ревизии \(атомарность расписки и ресурс под блокировкой топологии делает повтор безопасным\); автоматический повтор исключён, новый nonce для нерешённой попытки не выдаётся; определённые отклонения: 401 следует пути сессии, 403 обновляет реальные разрешения и отзыв снимает триггер без повтора, 404 вне контракта мутаций как отказ по цели, 409 требует авторитетного чтения топологии, 429/503 сохраняют осознанный повтор с тем же nonce; успех голосового закрытия остаётся в пределах принятого состояния 202 CLOSING и никогда не обещает физическое отключение от SFU. При закрытии голосового канала проверка привязана к исходной комнате и учётной записи. Интерфейс различает запрет входа, ожидаемое отключение участников и подтверждённое завершение.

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

- cmp.flutter.voice\_closure\_feedback: [clients/flutter/lib/src/features/admin/topology/voice\_feedback.dart](../../../../clients/flutter/lib/src/features/admin/topology/voice_feedback.dart), [clients/flutter/lib/src/features/admin/voice\_admission/closure.dart](../../../../clients/flutter/lib/src/features/admin/voice_admission/closure.dart), [clients/flutter/lib/src/screens/admin\_ui/build/channel\_feedback.dart](../../../../clients/flutter/lib/src/screens/admin_ui/build/channel_feedback.dart), [clients/flutter/lib/src/widgets/topology\_actions/confirm\_delete.dart](../../../../clients/flutter/lib/src/widgets/topology_actions/confirm_delete.dart)
- cmp.web.topology\_remove\_feedback: [clients/web/src/channel/member\_topology/topology\_remove\_feedback.ts](../../../../clients/web/src/channel/member_topology/topology_remove_feedback.ts)
- cmp.web.voice\_closure\_feedback: [clients/web/src/channel/voice\_close\_proof\_fence.ts](../../../../clients/web/src/channel/voice_close_proof_fence.ts), [clients/web/src/channel/voice\_closure/outcome.ts](../../../../clients/web/src/channel/voice_closure/outcome.ts)
