# Принятые изменения к v1.0

Применяются вместе с [действующими требованиями](current.md). Таблица заменяет
только названные положения; остальные REQ и gates оригинала сохраняются.
`accepted` означает разрешённое решение, а не runtime PASS.

## Нормативный приоритет — 2026-12-02

По прямому поручению владельца принят [PROJECT_MANIFEST.md](../../PROJECT_MANIFEST.md),
редакция 1.0, как высший нормативный документ проекта. Этот пакет требований,
принятые ADR и машинные контракты действуют в его пределах. [ADR-034](../adr/ADR-034-project-manifest-authority.md)
адресно заменяет только верхний уровень порядка источников ADR-033; исходный
текст v1.0, REQ/CAP, продуктовые исключения и открытые gates сохраняются.
Это принятие правил, не новая runtime-приёмка или заявление о технической
невозможности изменить файл. Новая редакция манифеста требует отдельного
явного решения владельца; реализационная задача не создаёт такое решение.

## Решения владельца от 2027-01-01

При сверке [#1071](https://github.com/BOOHTACORD/BOOHTACORD/issues/1071)
владелец уточнил два критерия для Web. Они заменяют только указанные ниже
ожидания исходных задач.

- [#68](https://github.com/BOOHTACORD/BOOHTACORD/issues/68) · REQ-CHAT-02, REQ-DM-01.
  В TEXT и DM пользователь листает историю вручную. Беседа открывается у последних
  сообщений или в сохранённой позиции, без баннера и автоматического перехода
  к первому непрочитанному. Разделитель «Новые сообщения» не требуется.
  Счётчики остаются в навигации. Курсор продвигается только в активной беседе
  на видимой странице до показанного сообщения. Если известен `first_unread_message_id`,
  соответствующая строка должна попасть в видимую область. Прокрутка назад
  не уменьшает курсор. [Сценарий чтения](../specs/spec-voice-platform/functional-contract.md#visitor-and-member).
- [#84](https://github.com/BOOHTACORD/BOOHTACORD/issues/84) · REQ-CHANNEL-02,
  REQ-VOICE-01, REQ-VOICE-03. Явный выбор голосового канала для входа разрешает
  одну попытку переноса без дополнительного подтверждения. Сервер отзывает
  прежний lease. Автовосстановление не забирает звонок у другой вкладки
  или устройства. [Условия переноса в ADR-012](../adr/ADR-012-mobile-voice-direct-entry.md).

## Действующие продуктовые изменения

| REQ / область | Действующее уточнение | Основание решения |
| --- | --- | --- |
| REQ-PLATFORM-01, REQ-UI-01/02 | Web и общие Flutter Windows/macOS/Android/iOS исходники входят в разработку; Android APK разрешён. iOS разработка и установка по запросу владельца не равны публичному iOS-релизу. | [ADR-006](../adr/ADR-006-android-client.md), [owner-requested iOS](../clients/ios/README.md), [консолидация ADR-033](../adr/ADR-033-repository-requirements-authority.md) |
| REQ-VOICE-01/03 | Android user-started mic/playback continuity допускается отдельными private nonsticky FGS; новая фоновая активация микрофона и автостарт после process restart запрещены. | [ADR-006 amendments](../adr/ADR-006-android-client.md), [#785](https://github.com/BOOHTACORD/BOOHTACORD/issues/785) |
| REQ-VOICE-03, REQ-DEPLOY-01 | После исчерпания SDK допускается повторный admission прежнего намерения/канала: текущая сессия, свежий JWT, transfer=false, bounded backoff, отмена/смена аккаунта и terminal moderation останавливают цикл. Mute/deafen сохраняются, PTT отпущен; screen capture не возобновляется скрытно. | Исходный REQ-VOICE-03, [#648](https://github.com/BOOHTACORD/BOOHTACORD/issues/648), [сверка ADR-033](../adr/ADR-033-repository-requirements-authority.md) |
| REQ-VOICE-02 | RNNoise v0.2, DeepFilterNet3 и Auto разрешены в обычных Web/Windows-сборках по принятому владельцем объёму #687. Один sender-mic engine; независимые AEC/AGC, fallback и truthful effective status. Apple ограничения не снимаются. | [#687](https://github.com/BOOHTACORD/BOOHTACORD/issues/687), [ADR-014](../adr/ADR-014-client-rnnoise.md), [ADR-033](../adr/ADR-033-repository-requirements-authority.md) |
| REQ-VOICE-02, REQ-AUDIO-01 | VAD/input gain и версионированные аудиопрофили разрешены; измерения и акустическое продвижение профиля отдельны. | [ADR-015 VAD](../adr/ADR-015-microphone-vad-input-gain.md), [ADR-016 profile](../adr/ADR-016-versioned-voice-audio-profile.md) |
| REQ-PLATFORM-01, REQ-VOICE-01/02 | Только Windows: явная локальная запись микрофонных источников текущего канала, Opus + nickname timeline; strict pause-all при mute/deafen/released PTT, terminal stop и bounded storage по #849. Нет system loopback, screen audio, облачной загрузки, серверного хранения или REC на других платформах. | Принятый [запрос #849](https://github.com/BOOHTACORD/BOOHTACORD/issues/849); [ADR-036](../adr/ADR-036-windows-local-voice-recording.md). WREC-приёмка остаётся открытой. |
| REQ-CHAT-02, REQ-UI-02, REQ-SECURITY-01 | Consent-bound addressed Web/mobile notifications разрешены: neutral metadata, текущий ACL, independent provider/device consent; внешняя доставка не доказана unit-тестом. | [ADR-030](../adr/ADR-030-addressed-background-notifications.md) |
| REQ-ARCH-01, REQ-VOICE-03 | Один application WebSocket заменяет roster/maintenance SSE по coordinated cutover #689. LiveKit signalling/media независимы, ошибки зависимости не выдаются за пустое состояние. | [ADR-031](../adr/ADR-031-application-realtime-websocket.md); [ADR-015 SSE — история](../adr/ADR-015-long-lived-voice-roster-sse.md) |
| REQ-DEPLOY-01 | GitHub master — единственный delivery authority. Доставка готовых подписанных server bundles с SBOM/provenance, проверкой trusted host key и совместимого rollback; сервер не пересобирает исходники. | [ADR-011 GitHub](../adr/ADR-011-github-delivery.md), [ADR-012 signed bundles](../adr/012-prebuilt-signed-server-releases.md) |
| REQ-CHANNEL-01, REQ-CHAT-01 | Явный read-only TEXT archive добавлен отдельно от недоступного DELETE archive; шесть реакций и admin TEXT pins не создают group DM или admin bypass. | [ADR-021](../adr/ADR-021-readonly-text-archives.md), [ADR-024](../adr/ADR-024-bounded-reactions-and-text-pins.md) |
| REQ-ADMIN-01, REQ-CHANNEL-01/02 | Сохраняются две роли. Для MEMBER администратор задаёт шесть независимых прав create/delete TEXT, VOICE и category; исходно create включён, delete выключен. Переименование, порядок, модерация и настройка прав остаются административными; создатель не получает owner-прав. | Согласованная владельцем продуктовая модель [role permissions v1](../features/role-permissions-and-channel-management-v1.md). Эта строка не превращает остальные предложенные детали документа в отдельное одобрение. |
| REQ-ADMIN-01/02, REQ-VOICE-01 | Временный voice timeout расширяет kick; idle/AFK перенос не означает выход из аккаунта. | [ADR-023](../adr/ADR-023-temporary-voice-timeout.md), [ADR-032 idle](../adr/ADR-032-idle-presence-and-afk-voice.md) |
| REQ-SCREEN-01/03/04, REQ-UI-01 | Voice-first degradation, layout, opt-in mini-player, room-only thumbnails и screen-profile/codec policy уточняют UI/SDK; не доказывают FPS или игру со звуком. | [ADR-007](../adr/ADR-007-voice-first-screen-degradation.md), [008](../adr/ADR-008-voice-stage-layout.md), [009](../adr/ADR-009-png-shell-geometry.md), [011 mini-player](../adr/ADR-011-opt-in-screen-mini-player.md), [013](../adr/ADR-013-room-scoped-screen-thumbnail-preview.md), [018 screen](../adr/ADR-018-versioned-screen-share-profile-contract.md), [026](../adr/ADR-026-native-screen-codec-policy.md) |
| REQ-DEPLOY-01, REQ-UI-02 | Update awareness и publisher-authenticated desktop install policy разрешены; publisher trust не выдаётся администратору deployment, наличие ZIP не равно подписи/релизу. | [ADR-016 update](../adr/ADR-016-client-update-awareness.md), [ADR-027](../adr/ADR-027-desktop-in-app-updates.md) |
| REQ-OPS-01, REQ-SECURITY-01 | Opt-in installation telemetry и consent-bound public GitHub support разрешены, без глобальных product accounts или доступа к чужим DM. | [ADR-018 tracing](../adr/ADR-018-user-flow-tracing.md), [ADR-028](../adr/ADR-028-installation-telemetry.md), [ADR-029](../adr/ADR-029-product-support-github-bridge.md) |

Остальные принятые ADR уточняют исходные security/auth, revocation, search,
post-commit invalidation и native factory semantics, не расширяя продуктовый scope.
Их полный перечень и статусы находятся в [manifest](manifest.json).
[Карта продукта](../adr/ADR-032-product-map-authority.md) принята для реализации
явным запросом владельца [#688](https://github.com/BOOHTACORD/BOOHTACORD/issues/688):
это проекция существующих REQ/CAP, parity, release и evidence, не второй backlog
или источник новых требований. Она сохраняет раздельные source/release/runtime
состояния и UNKNOWN при отсутствии доказательства. Предложенный
[TURN profile](../adr/ADR-017-restricted-network-turn-tls.md) не становится
принятым из-за наличия кода; его собственные условия сохраняются.

Новые исходники, сборки и публикации не являются неявными amendments.
Для нового решения указывайте owner source/принятый ADR и затронутые REQ;
обновляйте revision/manifest и traceability, не переписывая архивный оригинал.
