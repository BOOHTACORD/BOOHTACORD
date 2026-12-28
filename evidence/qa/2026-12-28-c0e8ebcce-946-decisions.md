# #946 · Что подтверждено по каждому решению · 28 декабря 2026 года

На момент сверки [эпик](https://github.com/BOOHTACORD/BOOHTACORD/issues/946) открыт.
Все 28 дочерних задач закрыты. Восемь PR слиты в master и входят в c05272a64.
Идентификаторы решений сверены с описанием эпика и [таблицей поставки](2026-12-27-desktop-946.md).
В каждой строке проверена лишь часть критериев. Ссылка на PR подтверждает
описанный объём и указанные в нём групповые проверки на исторической версии.
Она не доказывает прохождение каждого сценария на актуальной сборке.
Локальные измерения отмечены отдельно. Пустых результатов за PASS нет.

| Вариант | Issue | PR | Реализация и доступные свидетельства | Что остаётся подтвердить или исправить |
| --- | --- | --- | --- | --- |
| U01-A | [#948](https://github.com/BOOHTACORD/BOOHTACORD/issues/948#issuecomment-8003849575) | [#1016](https://github.com/BOOHTACORD/BOOHTACORD/pull/1016) | Web, локально [меню Flutter](2026-12-28-c0e8ebcce-946-menu.md) | Клавиатура macOS, края |
| U02-A | [#950](https://github.com/BOOHTACORD/BOOHTACORD/issues/950) | [#1025](https://github.com/BOOHTACORD/BOOHTACORD/pull/1025) | Выход, просмотрен снимок диалога Flutter | Все пути выхода и возврат фокуса |
| U03-A | [#949](https://github.com/BOOHTACORD/BOOHTACORD/issues/949) | [#1025](https://github.com/BOOHTACORD/BOOHTACORD/pull/1025) | Защита профиля при переходах, общий набор Flutter | Все способы покинуть грязную форму |
| U04-A | [#951](https://github.com/BOOHTACORD/BOOHTACORD/issues/951) | [#1025](https://github.com/BOOHTACORD/BOOHTACORD/pull/1025) | Независимые черновики прав, общий набор Flutter | Совместная правка двух участников |
| U05-B | [#952](https://github.com/BOOHTACORD/BOOHTACORD/issues/952) | [#1021](https://github.com/BOOHTACORD/BOOHTACORD/pull/1021), [#1025](https://github.com/BOOHTACORD/BOOHTACORD/pull/1025) | Кнопки в обоих клиентах, тесты доступности Web | Контраст на всех фонах и состояния |
| U06-B | [#953](https://github.com/BOOHTACORD/BOOHTACORD/issues/953) | [#1027](https://github.com/BOOHTACORD/BOOHTACORD/pull/1027) | Действия, снимки, семантика. [Пример U01](2026-12-28-c0e8ebcce-946-menu.md) | Все пары до и после |
| U07-B | [#958](https://github.com/BOOHTACORD/BOOHTACORD/issues/958) | [#1028](https://github.com/BOOHTACORD/BOOHTACORD/pull/1028) | [Web в четырёх размерах](2026-12-27-c0e8ebcce-946-flow.md), Windows с моделью голоса | Физическое сохранение медиа |
| U08-B | [#964](https://github.com/BOOHTACORD/BOOHTACORD/issues/964) | [#1029](https://github.com/BOOHTACORD/BOOHTACORD/pull/1029) | Просмотр с составом, групповые проверки roster | Большой список, фокус и полноэкранный режим |
| U09-B | [#963](https://github.com/BOOHTACORD/BOOHTACORD/issues/963) | [#1021](https://github.com/BOOHTACORD/BOOHTACORD/pull/1021) | Web и [четыре входа Flutter Windows](2026-12-28-c0e8ebcce-946-actions.md) | Живая комната, полноэкранный просмотр, macOS |
| U10-B | [#959](https://github.com/BOOHTACORD/BOOHTACORD/issues/959) | [#1029](https://github.com/BOOHTACORD/BOOHTACORD/pull/1029) | Действия сообщений, тесты чата | Фокус и положение истории в нативных клиентах |
| U11-A | [#960](https://github.com/BOOHTACORD/BOOHTACORD/issues/960) | [#1028](https://github.com/BOOHTACORD/BOOHTACORD/pull/1028) | Выбор источника и качества | Отмена системного диалога на двух ОС |
| U12-A | [#961](https://github.com/BOOHTACORD/BOOHTACORD/issues/961) | [#1028](https://github.com/BOOHTACORD/BOOHTACORD/pull/1028) | Длинное имя при открытом меню в Edge и Chromium | Масштаб и клавиатура на desktop |
| U13-B | [#954](https://github.com/BOOHTACORD/BOOHTACORD/issues/954#issuecomment-8003858275) | [#1016](https://github.com/BOOHTACORD/BOOHTACORD/pull/1016) | Web TextField, фокус и ошибки | Все варианты на реальном фоне |
| U14-A | [#955](https://github.com/BOOHTACORD/BOOHTACORD/issues/955#issuecomment-8003852902) | [#1016](https://github.com/BOOHTACORD/BOOHTACORD/pull/1016) | Клавиатура и размещение меню категории Web | Системная доступность |
| U15-B | [#956](https://github.com/BOOHTACORD/BOOHTACORD/issues/956) | [#1021](https://github.com/BOOHTACORD/BOOHTACORD/pull/1021), [#1025](https://github.com/BOOHTACORD/BOOHTACORD/pull/1025) | Обработка ошибок, [черновик DM](2026-12-27-c0e8ebcce-946-flutter.md) | Ошибки каждого сценария с повтором |
| U16-B | [#957](https://github.com/BOOHTACORD/BOOHTACORD/issues/957#issuecomment-8003856128) | [#1016](https://github.com/BOOHTACORD/BOOHTACORD/pull/1016) | Web, масштаб текста и zoom в Chromium | Системная клавиатура и DPI |
| U17-B | [#962](https://github.com/BOOHTACORD/BOOHTACORD/issues/962) | [#1021](https://github.com/BOOHTACORD/BOOHTACORD/pull/1021) | Web и [локальная проверка Flutter](2026-12-28-c0e8ebcce-946-volume.md) | Физический звук, живой reconnect, macOS |
| U18-B | [#965](https://github.com/BOOHTACORD/BOOHTACORD/issues/965) | [#1023](https://github.com/BOOHTACORD/BOOHTACORD/pull/1023) | Словарь Web и [проверки Flutter](2026-12-28-c0e8ebcce-946-status.md) | Живой сервер, системный диктор и macOS |
| U19-A | [#966](https://github.com/BOOHTACORD/BOOHTACORD/issues/966#issuecomment-8117800368) | [#1030](https://github.com/BOOHTACORD/BOOHTACORD/pull/1030) | Настройки Web и Flutter, клавиатура Web | Все переходы с несохранёнными полями |
| U20-A | [#967](https://github.com/BOOHTACORD/BOOHTACORD/issues/967) | [#1027](https://github.com/BOOHTACORD/BOOHTACORD/pull/1027) | Ошибки входа и регистрации, формы Web | Клиентские состояния при недоступном сервере |
| U21-B | [#968](https://github.com/BOOHTACORD/BOOHTACORD/issues/968) | [#1029](https://github.com/BOOHTACORD/BOOHTACORD/pull/1029) | Emoji, повтор после ошибки | Навигация в последней неполной строке на устройстве |
| U22-B | [#969](https://github.com/BOOHTACORD/BOOHTACORD/issues/969) | [#1029](https://github.com/BOOHTACORD/BOOHTACORD/pull/1029) | Адаптивные строки, проверки состава | Все длины имён и статусов на устройствах |
| U23-B | [#970](https://github.com/BOOHTACORD/BOOHTACORD/issues/970) | [#1028](https://github.com/BOOHTACORD/BOOHTACORD/pull/1028) | Очередь сообщений, [возврат в DM](2026-12-28-c0e8ebcce-946-text.md) | Повтор после переподключения в поставке |
| U24-A | [#971](https://github.com/BOOHTACORD/BOOHTACORD/issues/971) | [#1027](https://github.com/BOOHTACORD/BOOHTACORD/pull/1027) | Подсказки и управление полем пароля Flutter | Автозаполнение средствами ОС |
| U25-B | [#972](https://github.com/BOOHTACORD/BOOHTACORD/issues/972#issuecomment-8117803873) | [#1030](https://github.com/BOOHTACORD/BOOHTACORD/pull/1030) | Карточка обновления, [проверка Windows](../release/2026-12-27-c0e8ebcce-61.md) | Не зафиксирован числовой прогресс |
| U26-B | [#973](https://github.com/BOOHTACORD/BOOHTACORD/issues/973) | [#1028](https://github.com/BOOHTACORD/BOOHTACORD/pull/1028) | Вкладки, сохранение поиска, [архивация при поиске с двумя аккаунтами](2026-12-28-c0e8ebcce-946-archive.md), исправлены закрепления и возврат | Физическая клавиатура и Keychain на macOS |
| U27-B | [#974](https://github.com/BOOHTACORD/BOOHTACORD/issues/974#issuecomment-8117806139) | [#1030](https://github.com/BOOHTACORD/BOOHTACORD/pull/1030) | [Плотность, разделение по аккаунтам, Windows](2026-12-28-c0e8ebcce-946-text.md) | Масштабы ОС и длинные списки |
| U28-B | [#975](https://github.com/BOOHTACORD/BOOHTACORD/issues/975) | [#1029](https://github.com/BOOHTACORD/BOOHTACORD/pull/1029) | Управление голосом, [минимальное окно](2026-12-28-c0e8ebcce-946-text.md) | Живой звук и полный нативный сценарий |

## U26-B · Сбой обновления закреплений

Когда сервер уведомлял об изменении закреплений, ошибка загрузки прерывала
обновление раньше, чем контроллер сохранял причину. При отказе 403 виджет показывал
«Закреплений пока нет». [Регрессионный тест](../../clients/flutter/test/message_social/pin_refresh_test.dart)
до исправления упал именно на этой проверке.

[Контроллер](../../clients/flutter/lib/src/screens/workspace_ui/text_pins/controller.dart)
для последнего запроса активной сессии очищает старый список, курсор и право
управления, показывает ошибку и по-прежнему передаёт отказ ожидающему обработчику.
Проверены 403 при ожидании события, 503 при фоновом обновлении, повтор через
«Обновить закрепления» и переход к пустому списку только после ответа 200.

В clients/flutter прошли пять тестов с подменённым HTTP, анализатор без замечаний.

```sh
flutter test --no-pub test/message_social/pin_refresh_test.dart test/message_social/pin_widget_test.dart test/message_social/search_pin_context_test.dart test/search_tabs_test.dart
dart analyze lib/src/screens/workspace_ui/text_pins/controller.dart test/message_social/pin_refresh_test.dart
```

Ответ 404 предусмотрен в коде и отдельно не проверялся. Доставка по реальному
WebSocket и отзыв доступа на сервере в этой проверке не участвовали.

## U26-B · Возврат и изменение доступа

До исправления [возврат](../../clients/flutter/test/search_origin_test.dart)
передавал устаревшие данные канала или диалога и допускал выбор канала без
актуальной структуры. В [проверке отзыва](../../clients/flutter/test/search_revoke_test.dart)
ответ, задержанный до исключения канала из списка, вновь заполнял историю.
Исчезнувший из списка DM оставался выбранным. Все пять проверок сначала упали.

Теперь [возврат](../../clients/flutter/lib/src/features/workspace/search/navigation.dart)
выбирает текущую запись с совпадающими идентификатором и типом канала или
участником диалога. При успешном обновлении списка [обработка отзыва](../../clients/flutter/lib/src/features/workspace/search/access.dart)
удаляет состояние поиска исчезнувших бесед, сбрасывает выдачу открытого поиска
и отменяет приём запоздалой истории отозванной беседы. Остальные сохранённые
запросы остаются доступны. Сам по себе сетевой сбой не считается отзывом доступа.

В clients/flutter прошли 20 проверок на имитации API, включая существующие проверки
устаревших событий подключения и возврата фокуса. Анализ шести файлов без замечаний.

```sh
flutter test --no-pub test/search_origin_test.dart test/search_revoke_test.dart test/realtime_scope/topology_socket_fence_test.dart test/realtime_scope/topology_history_socket_fence_test.dart
flutter test --no-pub test/conversation_scope/member_open_test.dart test/realtime_scope/directs_socket_fence_test.dart
flutter test --no-pub test/workspace_screen_test.dart --plain-name 'desktop search restores context'
```

Отдельно проверена [архивация канала с двумя аккаунтами](2026-12-28-c0e8ebcce-946-archive.md).
[Блокировка участника](2026-12-28-c0e8ebcce-946-revoke.md) проверена на отдельном стенде.
Повтор через Windows DPAPI подтвердил удаление cookie и смену аккаунта.
Keychain и физическая клавиатура macOS остаются открытыми.
