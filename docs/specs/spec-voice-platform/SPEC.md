---
id: SPEC-voice-platform
companions:
  - architecture.md
  - functional-contract.md
  - delivery-and-verification.md
  - ../../../contracts/openapi.yaml
  - ../../../contracts/realtime.schema.json
  - ../../../contracts/mobile-client-contract.md
  - ../../../docs/API_AND_REALTIME.md
  - ../../../docs/ARCHITECTURE_AND_DATA.md
  - ../../../docs/ACCEPTANCE.md
  - ../../../docs/UI_SPEC.md
  - ../../../docs/MEDIA_PROTOTYPE.md
  - ../../../backlog/tasks.yaml
  - ../../../TODO.md
sources:
  - ../../requirements/current.md
  - ../../requirements/manifest.json
---

> **Консолидированный контракт.** Высший нормативный документ — [PROJECT_MANIFEST.md](../../../PROJECT_MANIFEST.md); подчинённые ему [действующие требования](../../requirements/current.md) содержат оригинал и принятые изменения. Этот SPEC сохраняет CAP-1…CAP-10 и companions; машинные схемы владеют полями в своей области. Scope, код, сборка, релиз и runtime acceptance различаются. Исторический evidence не подтверждает текущую поставку.

# Voice Platform — мастер-спецификация

## Why

Проект создаёт self-hosted веб-платформу одной гильдии для безопасного голосового общения, демонстрации игры со звуком, текстовых каналов и личных сообщений. Участникам нужен один понятный защищённый адрес вместо набора несвязанных сервисов, а владельцу — контролируемое администрирование и развёртывание без неявного расширения продукта до multi-guild или облачной социальной сети.

## Capabilities

- id: CAP-1
  intent: Посетитель может зарегистрироваться, войти и завершить сессию, а владелец может безопасно bootstrap/recover единственного администратора.
  success: Неавторизованный доступ к защищённым ресурсам отклоняется; текущая сессия выдаётся только через защищённую HTTP-only cookie, а штатные owner-команды не принимают пароль в аргументах командной строки.

- id: CAP-2
  intent: Администратор может поддерживать упорядоченную топологию одной гильдии из категорий и текстовых либо голосовых каналов.
  success: Изменение topology выполняется с серверной проверкой роли и revision-конфликтом без частичной перестановки или смены типа существующего канала.

- id: CAP-3
  intent: Авторизованный участник может создавать, читать, редактировать, удалять и искать сообщения в текстовых каналах, а также прикреплять защищённые файлы.
  success: Повторная отправка с тем же client message ID не создаёт дубликат, устаревшее редактирование конфликтует, удалённый контент не выдаётся, а каждая загрузка и выдача вложения повторно проверяет права.

- id: CAP-4
  intent: Два участника могут вести канонический личный диалог и видеть только собственную историю, поиск и непрочитанные сообщения.
  success: Пара DM состоит ровно из двух участников, а роль администратора не даёт чтения истории, вложений, поиска или cursor третьего участника.

- id: CAP-5
  intent: Авторизованный клиент может получать актуальное состояние через REST и один same-origin WebSocket.
  success: События имеют проверяемую JSON-схему, ресинхронизация явно требует refresh, а отозванная серверная сессия закрывает WebSocket без выдачи новой привилегии.

- id: CAP-6
  intent: Участник может явно подключаться к одному голосовому каналу, управлять микрофоном и прослушиванием и получать комнатные LiveKit credentials.
  success: Сервер выдаёт не более одного активного logical voice lease на аккаунт и подписывает короткоживущий room-scoped credential только после проверки lease, сессии, пользователя и канала.

- id: CAP-7
  intent: Участник может выбрать источник демонстрации экрана/игры, публиковать его через LiveKit и просматривать один выбранный удалённый stream без лишних подписок.
  success: Захват запрашивается только явным действием, невыбранные screen tracks не attach'ятся, а остановленный источник освобождает media и возвращает UI к честному placeholder.

- id: CAP-8
  intent: Пользователь может работать с русским интерфейсом одной гильдии на desktop и мобильных платформах из утверждённого scope, включая чат, DM, voice dock, участников и stream viewer.
  success: UI отображает loading/error/reconnect/permission-denied состояния, доступен с клавиатуры и сохраняет управление при ширине от 1024 CSS px и zoom 125–150%.

- id: CAP-9
  intent: Оператор может развёртывать и обслуживать API, PostgreSQL, LiveKit, web и reverse proxy как один приватно-сегментированный Compose-контур.
  success: Миграции запускаются отдельно до API, внешне открыты только предусмотренные edge/media пути, health и maintenance admission дают безопасный статус, а приватные management/metrics пути не публикуются.

- id: CAP-10
  intent: Разработчик интеграционного клиента может использовать версионированные backend-контракты без изобретения мобильной аутентификации или обхода ACL.
  success: HTTP-модели генерируются из OpenAPI, realtime из JSON Schema, а lifecycle cookie-сессии, voice lease и LiveKit credential описан в отдельном интеграционном контракте.
  pilot: Степень внедрения — один реализованный пилот: `GET /api/v1/direct-messages/{directMessageID}/messages` (`listDirectMessageHistory`). Четыре response-модели (`DirectMessageMessagePage`, `DirectMessageMessageHistoryItem`, `DirectMessageReplyPreview`, `TextMessageAttachment`) сгенерированы из `contracts/openapi.yaml` (OpenAPI Generator 7.28.0, pinned JAR; revision источника закреплён в `contracts/direct-message-history.fixtures.json`) и реально подключены к живому ответу: Go-handler мапит домен через generated DTO, web `loadDirectMessageHistory` и Flutter `DirectHistoryApi` декодируют и мапят через generated модели поверх общего корпуса fixtures. Команды: обновление моделей — `task generate:dm-history-dto`, drift-проверка — `task check:dm-history-dto`; drift также встроен в `tools/verify/contracts/verify-contracts.ps1`. Путь следующего endpoint повторяет пилот: fixtures-кейсы с web/flutter клиентскими политиками, raw-проверки до generated-декодера, generated DTO в живом ответе. Целевая формулировка CAP-10 (все HTTP-модели из OpenAPI, realtime из JSON Schema) остаётся roadmap; пилот покрывает один endpoint.

## Constraints

- Один deployment обслуживает ровно одну гильдию; глобальных пользователей, федерации, discovery и межсерверной коммуникации нет.
- Клиент: Vue 3, TypeScript, Vite, Pinia, LiveKit Client; backend: Go, PostgreSQL и WebSocket; медиа: self-hosted LiveKit/WebRTC. Go не проксирует RTP, RTCP или audio/video payload.
- Каждая операция над ресурсом проверяет серверную сессию, статус пользователя и ACL. Негадаемый ID, URL или клиентский кэш не являются правом доступа.
- DM принадлежит только двум участникам; административная роль не создаёт обхода его ACL.
- Пароли, session/reset/media credentials, содержимое сообщений/DM/вложений и высококардинальные идентификаторы не попадают в логи, evidence или telemetry.
- Production использует HTTPS/WSS, secure cookie, CSRF/Origin-проверку мутаций, parameterized SQL, непубличные PostgreSQL/storage/LiveKit management interfaces и закреплённые образы без `latest`.
- Нельзя заявлять поддержку game audio, absence of digital loop, media revocation, quality profile или capacity без требуемого hardware/load evidence в `evidence/`.

## Non-goals

- Multi-guild, global users/friends, federation, server discovery, закрытые per-channel ACL, group DM и групповые звонки.
- Camera, transcription, произвольные bots/webhooks, email/OAuth/invites, custom SFU, Kubernetes/HA, Redis по умолчанию. Recording исключён, кроме принятого Windows-local microphone-source scope #849; его приёмка остаётся открытой. Consent-bound support/push используют только свои принятые ADR.
- Backup jobs, snapshots, `pg_dump`, public object storage и TTL опубликованной истории.
- Bearer/mobile OAuth transport и публичное LiveKit management API. Android/iOS разработка и consent-bound push разрешены в [текущих границах](../../requirements/amendments.md), но публичный iOS-релиз и реальная доставка уведомлений не следуют из общего Flutter-кода. Secure-cookie и Origin/CSRF контракт сохраняется.
- Обещание визуальной идентичности Discord или подтверждённой поддержки Safari, Firefox и Linux.

## Success signal

Рабочая поставка позволяет разным участникам на Windows и Apple-Silicon macOS войти в одну гильдию, поговорить в голосовом канале и передать реальную игру со звуком наблюдателю без устойчивой цифровой петли; параллельно API не допускает подтверждённых ACL-утечек. До этого сигнала обязательны зелёные автоматические проверки, POC-01/02/03, измеренный capacity gate и доказанный CI/CD deploy/smoke на выбранной инфраструктуре.

## Assumptions

- GitHub `master` — единственный delivery authority; [ADR-012](../../adr/012-prebuilt-signed-server-releases.md) заменяет source-build части ADR-011 готовыми подписанными server bundles. Конкретные production receipts подтверждают только свои SHA; GitVerse run #1653749 — история. Текущий rollout/smoke проверяется отдельно.
- Владелец продолжает владеть production secret material и выполняет bootstrap/recovery только в защищённом терминале согласно операторской документации.

## Open Questions

- Когда будут выполнены два независимых POC-01 прогона с физическими наблюдателями: Windows и Apple-Silicon macOS?
- Какой измеренный capacity profile и инфраструктурный размер подтверждают 100 голосовых участников, до 20 участников в комнате и screen-publisher profile?
- Когда будут подтверждены публичный iOS release/support matrix и физические platform gates? Cookie/Origin/CSRF для native уже определены ADR-006 и mobile contract; новый bearer flow не требуется.
