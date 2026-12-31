# Версии клиентов и статус возможностей

Версию читайте в манифесте конкретной ревизии. Для точного состава поставки
используйте commit SHA и `artifact-manifest.json`; наличие новой версии в
исходниках не означает публикацию или прохождение физической приёмки.

Scope задают [действующие требования](../requirements/current.md), а не таблица
наличия кода. Web и Flutter Windows/macOS/Android/iOS входят в разрешённую
разработку. Сборку сверяют с точным source/artifact manifest; релиз — с
публикацией и подписью; установку — с receipt; runtime — с evidence конкретной
платформы. iOS development/install не означает публичный App Store/TestFlight
релиз. Push требует отдельной provider/device-приёмки, Windows #849 — своего
WREC gate; другим платформам recording не разрешён.

| Клиент | Источник версии | Значение | Что оно означает |
| --- | --- | --- | --- |
| Web | [`client-build.json`](../../contracts/client-build.json) | `builds.web` | Production определяется точным commit SHA/OCI digest |
| Windows | [`client-build.json`](../../contracts/client-build.json) | `builds.windows` | Установщик/ZIP, publisher signature и installed/runtime evidence проверяются отдельно |
| macOS | [`client-build.json`](../../contracts/client-build.json) | `builds.macos` | Архитектура, signing/notarization, публикация и device acceptance независимы |
| Android | [`client-build.json`](../../contracts/client-build.json) | `builds.android` | `versionName` и build number; split APK добавляет ABI-код |
| iOS | [`client-build.json`](../../contracts/client-build.json) | `builds.ios` | Build name/number передаются в Xcode; публикация и приёмка отдельные |

`/api/v1` — версия серверного HTTP-контракта, не версия приложения. Совместимость проверяется вместе с [`openapi.yaml`](../../contracts/openapi.yaml), [`realtime.schema.json`](../../contracts/realtime.schema.json) и [mobile contract](../../contracts/mobile-client-contract.md). Не выводите номер релиза из даты или одного зелёного CI.

## Правила изменения версий

1. Обновляйте идентификатор нужной платформы в `contracts/client-build.json`. Для Web выполните `python -m tools.release.client_updates.sync --write`. Для приложений сверяйте [фактически опубликованные файлы](../architecture/client-updates.md) после выпуска.
2. При пользовательском релизе записывайте commit SHA, версию, платформу/архитектуру, hash артефакта, контрактную ревизию и ссылку на evidence. Для web сохраняйте OCI digest; для Android — подписанный APK/AAB, для iOS — подписанный archive/IPA после утверждения платформы.
3. Меняйте build number при новой Android/iOS сборке, распространяемой тестировщикам или пользователям; release name меняйте при согласованном изменении продукта. Не переписывайте уже выпущенный артефакт тем же номером.
4. Версия Flutter не является заявлением о полной Flutter ↔ web parity. Открытые gaps и проверки поддерживаются в [parity map](../flutter-web-parity.md) и [TODO](../../TODO.md).

## Что реализовано в исходниках

| Область | Web | Android Flutter | iOS |
| --- | --- | --- | --- |
| Авторизация, профиль, topology, TEXT/DM, поиск, вложения | Есть | Есть в общем Flutter-коде | Общий Flutter-код и iOS runner есть; на устройстве пока подтверждён экран входа |
| Мобильный старт и жесты | Не применяется | [Стартовая шторка с единым списком текстовых и голосовых каналов, прямой вход в голосовую комнату, ответ, обновление истории и плавные переходы](ios/GESTURES.md) в общем Flutter-коде | Код и widget-тесты есть; ручная проверка на iPhone открыта |
| Голос, prejoin roster, настройка аудио, просмотр экрана | Есть | Есть в общем Flutter-коде | Платформенное поведение не проверено |
| Публикация экрана | Browser capture UI | Android native flow в исходниках | In-app capture в исходниках; фактический захват на устройстве не проверен |
| Административные действия | По серверной роли | UI в общем Flutter-коде | iOS-сборка есть; ACL-приёмка не проводилась |

Таблица означает наличие кода, а не успешную физическую приёмку. Подробности реализованного и открытого — [Flutter ↔ web parity](../flutter-web-parity.md), [DONE](../../DONE.md), [backlog](../../TODO.md) и [evidence](../../evidence/README.md).
