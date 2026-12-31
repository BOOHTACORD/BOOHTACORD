# BOOHTACORD — голосовая платформа одной гильдии

Начинайте с [главного манифеста проекта](PROJECT_MANIFEST.md), затем читайте подчинённые ему [действующие требования](docs/requirements/current.md): репозиторный оригинал и принятые изменения. Манифест задаёт правила продукта и разработки; scope, код, сборка, релиз и runtime-приёмка различаются.

Self-hosted голосовые и текстовые каналы, личные сообщения и демонстрация
экрана со звуком. Один deployment обслуживает одну изолированную гильдию.

[Сайт и актуальные версии](https://boohtacord.github.io/BOOHTACORD/#download) · [Установка и первый вход](docs/clients/install.md) · [Все выпуски](https://github.com/BOOHTACORD/BOOHTACORD/releases)

## Выберите способ подключения

| Клиент | Как начать | Особенности |
| --- | --- | --- |
| Web | Откройте HTTPS-адрес своей гильдии | Для голоса разрешите микрофон, для показа экрана выберите источник |
| Windows x64 | Запустите Setup.exe, в том числе при переходе с ZIP | Обновление установленного клиента проверяет подпись пакета |
| macOS | Разархивируйте приложение в `/Applications` | Учитывайте ограничения Gatekeeper и статус нотарификации |
| Android | Установите APK для своей архитектуры | Для Push нужны GMS, разрешение ОС и [настройка доставки](docs/operations/notifications/publisher.md) |
| iOS | [Сборка для разработки](docs/clients/ios/README.md) | Публичной загрузки на сайте нет |

Администратору пригодятся [развёртывание](https://boohtacord.github.io/BOOHTACORD/#deploy),
[создание первой учётной записи](docs/runbooks/administrator.md) и [обновление сервера](docs/runbooks/releases.md).
Разработчику — [локальный запуск и тесты](docs/runbooks/development.md) и [матрица возможностей](docs/clients/versions.md).

<details>
<summary>Голосовая комната и настройки микрофона в Web на тестовых данных</summary>

![Два участника и панель управления голосом](docs/clients/screenshots/voice.png)

![Выбор устройства, чувствительность, быстрые клавиши и шумоподавление](docs/clients/screenshots/audio.png)

</details>

## Где находится код

| Компонент | Проект | Ответственность |
| --- | --- | --- |
| API | [backend](backend/go.mod) | Go, PostgreSQL, HTTP/WebSocket и серверные ACL |
| Web | [clients/web](clients/web/README.md) | Vue 3, TypeScript, Pinia и LiveKit Client |
| Native | [clients/flutter](clients/flutter/README.md) | Один Flutter-проект с Android/iOS/macOS/Windows runners |
| Runtime | [deploy](deploy/compose.yaml) | Compose, Caddy, LiveKit и private storage |
| Команды | [Taskfile](Taskfile.yml), [tools](tools/toolchains.json) | Общие проверки, сборка и установка |

LiveKit передаёт медиа; API не проксирует RTP/RTCP. DM доступен только двум
участникам, включая ограничения для администратора. Камера, федерация и
резервные копии не входят в продукт. Запись исключена, кроме принятого
Windows-local microphone-source scope #849; его реализация и приёмка отдельны.

Администратор настраивает для роли MEMBER шесть разрешений создания и удаления категорий, текстовых и голосовых каналов. Web и общий Flutter-клиент для Android, iOS, Windows и macOS обновляют effective permissions без повторного входа; сервер проверяет ACL для каждой команды и сохраняет actor-scoped idempotency receipt.

## Начало работы

Установите версии инструментов из [tools/toolchains.json](tools/toolchains.json)
и Python-зависимости: `python -m pip install -r tools/requirements-ci.txt`.
Далее из корня репозитория:

```sh
task doctor
task check:contracts
task test:web
task test:flutter
task test:backend
```

Без Task доступны те же команды `python -m tools.ci.native.doctor`,
`python -m tools.ci.native.contracts`, `python -m tools.ci.native.web`,
`python -m tools.ci.native.flutter` и `python -m tools.ci.native.backend`.
Backend gate требует отдельную тестовую PostgreSQL 17 и отвергает пропуски
интеграционных тестов. Переменные и порядок запуска — в
[инструкции разработки](docs/runbooks/development.md).

Локальный контур использует `.env.example` как шаблон для личного `.env`:

```sh
docker compose --env-file .env -f deploy/compose.yaml -f deploy/compose.dev.yaml up --build -d
```

Заполните собственные секреты и адрес LiveKit до запуска. Первого администратора
создавайте по [операционной инструкции](docs/runbooks/administrator.md).
Не добавляйте `.env`, ключи, пользовательские сообщения или вложения в Git.

## Сборка и доставка

GitHub `master` — текущий источник поставки. CI выполняет общие проверки,
builder создаёт подписанный bundle с OCI digests, SBOM и provenance.
Установка в production требует отдельного подтверждения. После установки проверяются версия Web, каталог, вход и голос.
Подробности: [доставка и откат](docs/runbooks/releases.md),
[ADR о подписанных выпусках](docs/adr/012-prebuilt-signed-server-releases.md).

Native-дистрибутивы и их metadata сохраняются как CI/release artifacts.
Идентификаторы сборок заданы в [client-build.json](contracts/client-build.json).
Сайт читает [каталог обновлений](deploy/client-updates/catalog.json).
[Синхронизация и проверки](docs/architecture/client-updates.md) учитывают публикацию каждой платформы отдельно. Исходники не служат хранилищем APK.
[Native builds](docs/clients/native-builds.md) описывает команды и подписи.

## Документация и статус

- [Навигация документации](docs/README.md), [текущая архитектура](docs/architecture/README.md).
- [Спецификация](docs/specs/spec-voice-platform/SPEC.md), [OpenAPI](contracts/openapi.yaml), [realtime schema](contracts/realtime.schema.json).
- [Роли и управление каналами](docs/features/role-permissions-and-channel-management-v1.md), [TODO фичи](backlog/ROLE_PERMISSIONS_TODO.md).
- [Android](docs/clients/android.md), [iOS](docs/clients/ios/README.md), [версии](docs/clients/versions.md), [Flutter parity](docs/flutter-web-parity.md).
- [Граф задач](backlog/tasks.yaml), [оставшаяся работа](TODO.md), [проверенные результаты и история](DONE.md).
- [Evidence](evidence/README.md), [условия приёмки](docs/ACCEPTANCE.md).

Успешный test/build или `/api/v1/health` не подтверждает физическое качество
медиа, нагрузочную ёмкость или полную продуктовую приёмку. Результат относится
к SHA, окружению и сценарию, указанным в конкретной записи evidence.

Перед изменениями прочитайте [AGENTS.md](AGENTS.md). При изменении контрактов
согласованно обновляйте schema, реализацию, тесты и mobile contract.
