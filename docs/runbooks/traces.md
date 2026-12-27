# Разбор пользовательской проблемы в Traces

Откройте [BOOHTACORD | Traces](https://grafana.fa.shaneque.ru/d/boohtacord-traces/boohtacord-7c-traces?orgId=1).
UID остаётся `boohtacord-traces`, org=1. Фильтры помогают искать, но не заменяют ACL Grafana/Tempo. Не публикуйте snapshots, имена или диагностические ID.

[Десять сценариев диагностики и проверка приватности](trace-journeys.md)

## Найти действие и причину

1. Выберите время, пользователя, затем session → visit → flow/media. Старые ссылки
   `var-user`/`var-session` сохраняются. После изменения родительского фильтра
   проверьте зависимые значения; сбросьте недоступное значение в All. All включает
   legacy-записи без новых атрибутов; конкретный visit не может восстановить
   отсутствовавшую историческую корреляцию.
2. Начните с истории действий: operation, flow, attempt, stage, outcome, reason.
   Платформа клиента и producer service — разные фильтры: API может экспортировать
   измерение Web/Flutter. Client version и API service version также различаются.
3. Откройте trace выбранной попытки. Start/checkpoints — дочерние spans root-terminal
   этой попытки. Retry сохраняет flow ID, увеличивает attempt и имеет другой trace.
   Связанные traces/worker attempts открываются отдельно по links/flow. Совпадение
   flow ID не создаёт cross-trace waterfall и не доказывает причинность само по себе.
4. `failed`, `timeout`, `rejected`, `cancelled`, `superseded` — разные результаты.
   Отсутствие terminal/root — **неполное наблюдение**, а не доказанный сбой/успех:
   учитывайте окно поиска, поздний span, sampling, retention и лимит выборки.
5. Для HTTP возьмите серверный `X-Request-ID` и найдите `span.request_id` в Tempo
   или локальный безопасный access event. Cookie/токен/URL/query/body не нужны.
   Ошибка до login ищется в отдельной технической истории без фиктивного user.id.
   On authenticated HTTP traces, `span.client.platform` and `span.app.client.version`
   are optional bounded client claims associated with the current session.
   `resource.service.version` identifies the API build. All includes older and
   pre-login records with unknown client metadata; a specific client filter
   requires a matching recorded value.

История — ограниченная sampled-выборка (лимиты указаны на панели), не полный аудитный журнал и не источник точных counters/SLO. Короткое действие с одним span
валидно. Для частоты/ошибок/p95 используйте aggregate metrics; WebSocket request duration — время соединения, а не задержка handshake.
При восстановлении OTLP после паузы возможны идентичные копии одного span в Tempo.
Сопоставляйте `(trace ID, span ID)` для одного наблюдения и проверяйте отдельный
attempt/trace для повтора действия. Противоречащие друг другу копии требуют расследования.
В раскрываемой технической секции есть отдельные таблицы серверных исходов
изменения названия гильдии, приветствия и AFK. Выберите пользователя, сессию
и при необходимости версию API; 2xx, 4xx и 5xx видны в HTTP-колонке. Откройте
трейс для точных событий и причин. Один PATCH может появиться в нескольких таблицах.

Панель 83 «Личные сообщения · HTTP-результаты» использует девять семейств
серверных событий DM. Выбирайте пользователя, сессию, producer, версию API
и известную платформу. Шаблон маршрута и HTTP-статус позволяют отличить
принятие, штатный отказ и серверный сбой; точное событие видно в трейсе.
Успешный HTTP может быть идемпотентным подтверждением. Доставка и отображение
у другого участника требуют отдельного наблюдения. Не выводите содержимое
или идентификаторы диалога, сообщения и адресата в диагностические отчёты.

Панель 85 «Текстовые каналы и архивы · HTTP-результаты» использует 14 семейств
событий фиксированных маршрутов: сообщения, вложения, реакции, закрепления,
курсор чтения, поиск и операции архива. Выберите пользователя и сессию,
при необходимости платформу и версии API/клиента. 2xx включает идемпотентное
подтверждение; 4xx и 5xx видны отдельно. Общий поиск может включать допустимые
личные сообщения. Точные событие и шаблон маршрута доступны по trace link.
Панель описывает серверный HTTP-результат, а доставка и отображение требуют
отдельных наблюдений. Не переносите текст, поисковые строки, имена вложений и
идентификаторы ресурсов в отчёты.

Панель 86 «Структура и аккаунты · HTTP-результаты» показывает результаты
администрирования категорий, каналов, аккаунтов, ссылок сброса пароля и
голосовых ограничений. Выбранные пользователь и сессия обозначают инициатора.
HTTP 202 при timeout означает принятую серверную операцию. Для отзыва аренды
и изменения аккаунта панель 87 показывает точные дочерние spans с `outcome`,
`reason` и `stage`; откройте trace для commit/enqueue и отдельного SFU worker.
Дочерние spans без клиентской метаинформации видны при All или из родительского
trace панели 86. Целевые аккаунты, аренды и ссылки сброса не выводятся. Реальное
отключение клиента и слышимость подтверждаются самостоятельными сценариями.

Панель 88 показывает регистрацию, выход, завершение сброса пароля и изменения
профиля. All включает исходы с неизвестной идентичностью. Регистрация связана
с созданным аккаунтом до появления сессии, сброс пароля имеет неизвестную
идентичность, защищённый выход связывается с аккаунтом и сессией после проверки
совпадения. 204 без действующей сессии может означать идемпотентный выход.
После удаления аватара чтение отсутствующего аватара возвращает ожидаемый
404; только ошибка зависимости получает серверный 5xx.
Панель 89 показывает исход приветствия, факт commit, включённость и этап сбоя.
Результат failed после commit означает сбой realtime, при откате транзакции
предварительный ID виден только при All. Для клиентской метаинформации
используйте родительский trace панели 88. Содержимое приветствия не выводится.

Панель 90 показывает серверные этапы отправки и записи сообщения. Результат
`app.storage.result` различает `committed`, `replayed`, `rejected`; ожидаемый
отказ доступа имеет rejected/permission_denied, сбой зависимости — failed.
Панель 91 разделяет выдачу голосовой аренды и media credential. Обе панели
используют платформу и версию, записанные в дочернем этапе после
проверки текущей диагностической сессии. All включает неизвестную метаинформацию.
Панель 92 GLOBAL показывает самостоятельные периодические batch workers —
архивирование канала, уведомления об отзыве и SFU confirmed/pending.
Нулевой счётчик отражает пустой наблюдавшийся batch, отсутствующее поле —
unknown. SFU pending учитывает записанную повторную попытку; ошибка её записи
видна в span попытки как `retry_persist_failed`. `participant_absent` требует
подтверждения приватным RoomService. Для конкретного пользователя используйте
trace команды и связанную попытку SFU, если запрос записал causal reference.

Панель 93 GLOBAL показывает выборку legacy-фаз desktop-обновления для
Windows/macOS. `version` обозначает предложенный пакет, а `app.client.version`
обозначает необязательную версию запущенного клиента. `duration_ms` измеряет
время между переходами; первая запись может включать ожидание в idle. Выбирайте
producer, платформу и известную версию клиента. Старые записи без версии
клиента доступны при All. Для user/session/visit/flow/operation/media/outcome
и версии API также установите All: эта история не содержит их корреляции.
Фаза ready или restart подтверждает вход в состояние координатора. Фактическая
установка и запуск новой версии требуют отдельной установленной приёмки.

Панель 94 GLOBAL показывает sampled spans `notification.attempt` для фактических
вызовов Web Push и мобильного relay. Выбирайте producer и версию API, остальные
фильтры оставляйте в All. Результат транспорта сохраняется до завершения
транзакции доставки. Например, `configuration_error` может закончиться
`permanent_failure` в span и назначенным `retry` в очереди; отсутствие транспортного
адаптера также может дать durable retry без span вызова. Сопоставляйте с очередью
и durable stages на dashboard уведомлений. `accepted_by_relay` означает
принятие relay, `accepted_by_provider` означает подтверждение провайдера;
доставка на экран ОС, открытие и чтение требуют независимого наблюдения.
Глобальная выборка не содержит идентификаторов получателя и не служит счётчиком.

Для курсора текстового канала панель `GLOBAL · unavailable text read cursors / second`
считает только известный обработчику отказ `unavailable`, а не все HTTP 404.
Связанная таблица показывает sampled-событие `app.channel.read_cursor.unavailable`;
оно не раскрывает, недоступен канал, сообщение или доступ. Панели глобальные,
не фильтруются по пользователю и не превращают отсутствие серии в ноль.
Отдельная глобальная панель AFK показывает только подтверждённый отзыв lease с
записью задачи очистки либо ошибку маршрутизации кандидата. Появление участника
в AFK-канале и завершение очистки SFU требуют отдельных наблюдений.

Для автоматического перехода в AFK найдите `voice.join` с необязательным
`app.voice.join.trigger=afk_move` в истории действия (41), неудачных попытках
(43) или штатных отказах (50). Terminal с `success` означает наблюдаемое
клиентом подключение к целевой комнате. Прежняя версия relay может отбросить
новый необязательный атрибут, сохранив сам trace; отсутствие признака означает
неизвестную причину входа. Панель 68 считает отдельный серверный факт
`lease_revoked`, то есть завершённый отзыв аренды и запись задания очистки,
и не подтверждает прибытие клиента или физическую слышимость.

Для Android найдите `voice.background` в панели истории действий (41).
`authorize/rejected/conflict` означает, что запуск фонового сервиса сейчас
не разрешён политикой видимости Activity. `request/rejected/conflict` означает
отказ при попытке запуска или уже ожидающую завершения попытку.
`timeout/deadline` различает истечение срока проверки допуска или запуска
по полю stage. Эти тайм-ауты и ошибки сервиса `failed/dependency` видны в
панели 43, штатные отказы и отмены владельца в панели 50.
`ready/success` подтверждает готовность сервиса mediaPlayback; фактическую
слышимость и непрерывность RTP проверяют отдельными медиа-сценариями.

## Техническая история и media

Служебные HTTP, heartbeat/polling, raw media и legacy находятся в свёрнутых технических разделах. Успешный unscoped presence GET/PUT не экспортируется как
клиентское действие. Серверные count/latency остаются; ошибки, stop и реальные переходы состояния сохраняются. Native успешный auth/session poll также исключён
из spans; operational aggregates и его ошибки остаются.

Для просмотра экрана выберите viewer/session/visit/media, проверьте stage `subscribe` → `track`/`decoded` → **first presented frame**. HTTP ack, connected
и подписка не доказывают предъявление кадра или слышимость. Message send success после sender render не является receiver read receipt. Переключение fullscreen/mini
не означает новую media session. При неподдерживаемом сопоставлении нескольких публикаций используйте конкретный trace и ограничение корреляции на панели.

`app.media.*` — flow schema, `media.*` — legacy API report; не складывайте их. `app.media.bitrate_bps` имеет bit/s; legacy `media.bitrate_kbps` — kbit/s.
RTT/jitter/first-frame — ms; metric freshness в seconds. Проверяйте direction, provenance, source, sample age/window/generation и время самой записи. Requested
profile, capture settings, encoded/decoded/presented FPS — разные слои. Target FPS не заменяет измеренный FPS; неподвижный экран может давать меньше новых кадров.
Отсутствующее/stale/unknown не является нулём или healthy. Историческая последняя строка не доказывает, что пользователь сейчас подключён. Показатели клиента не
являются измерением мощности оборудования или end-to-end latency.

## Отличить отсутствие telemetry от продуктового сбоя

Проверьте последовательно producer queue/dropped/retried → relay accepted/rejected и receipt age **по источнику** → Collector refused/failed/queue/send → Tempo
доступность и query конкретного synthetic trace. Relay 202/last_accept доказывает приём batch, а не хранение в Tempo. Исправный другой источник не должен скрывать
отказ выбранного. `up` означает только доступность scrape target; отсутствие серии/активности и ошибка datasource — разные состояния. Не подставляйте zero.

Клиентская очередь 128, batch16, timeout3s, retry≤2; server SDK queue128/batch16, export timeout3s; Collector queue128,2 consumers,retry horizon30s. Фактические
версии/конфиги и runtime результаты фиксируются отдельно в evidence. При outage сама клиентская диагностика может теряться; продукт не ждёт её экспорта.
Head sampling может исключить всё действие вместе с ошибкой: обещания «все ошибки сохраняются» нет. Web `VITE_TRACE_SAMPLE_RATIO`, Flutter `TRACE_SAMPLE_RATIO`,
server `OTEL_TRACES_SAMPLER`/`OTEL_TRACES_SAMPLER_ARG`; для изолированного pilot=1.

[Каталог сигналов](../observability/signal-catalog.json) связывает producer/hash, сценарий, имя до/после экспорта, type/unit/labels, частоту, store, consumers и
решение. Native `voice_platform_*` private collectors не становятся OTLP сами. Не суммируйте native scrape и mirror одного наблюдения. Каталог — source contract;
факт доставки после relay/Collector и final SHA подтверждает отдельное evidence.
Поле `consumer_review` — предварительная классификация по исходникам: найденная
ссылка, необходимость разобрать потребителя пользовательского результата или
потенциально неиспользуемый технический сигнал. Правила классификации не доказывают
работу запроса, отсутствие внешних потребителей или допустимость удаления. Для
каждой записи сохраняйте отдельный результат проверки доставки и действия владельца.

## Проверка и безопасная поставка

### Предупреждения переменных Tempo

Если фильтр сообщает `Scope for tag ... not found`, сначала проверьте наличие
свежего synthetic trace и запрос ресурсов тегов во вкладке Network. В локальном
Grafana 13.3 с Tempo 2.10.3 запрос без `start`/`end` возвращал только текущие
теги; атрибуты сохранённых traces появились при запросе с временным диапазоном.
В отдельном QA datasource `jsonData.timeRangeForTags: 86400` задаёт предел
поиска тегов в 24 часа; для более широкого окна фильтры не обязаны содержать
все исторические значения. Это не доказывает наличие проблемы в production.
Описание поведения: [Tempo API](https://grafana.com/docs/tempo/latest/api_docs/),
[настройки datasource](https://grafana.com/docs/grafana/latest/datasources/tempo/configure-tempo-data-source/additional-settings/)
и [обсуждение Grafana](https://github.com/grafana/grafana-tempo-datasource/issues/236).

Перед возможным изменением production отдельно проверьте версию Grafana, источник
provisioning и действующие настройки datasource. Сохраните UID, org, ACL и все
существующие настройки; секретные поля нельзя восстановить обычным readback.
Не перезаписывайте неизвестные поля и не сбрасывайте credentials. Применение и
откат выполняет владелец через действующий управляемый процесс после разрешения.
Проверьте 15m/6h/24h, All, выбранные и несколько значений, пустой результат,
задержку и cardinality; изменение диапазона может увеличить стоимость запросов.
Production проверка и измерение стоимости остаются отдельными результатами.

```sh
python -m tools.observability.signal_catalog.build --check
python -m unittest tools.observability.signal_catalog.test_build tools.verify.trace_dashboard.test_traces_dashboard tools.verify.trace_dashboard.test_flow_dashboard
python tools/qa/trace_queries/check_trace_queries.py http://127.0.0.1:13200 docker/observability/dashboards/traces.json
```

[Изолированный runtime/fault harness](../../tools/qa/tracing_flow/README.md) проверяет реальный SDK → sanitizing relay → Collector → Tempo. Его synthetic
principal и Flutter test engine не доказывают production cookie/native device
или физическую media-приёмку. Для клиентских изменений используйте также
`tools/qa/local_features/check.sh --feature telemetry --base <base> --real-stack`.

Перед поставкой прочитайте **действующий** JSON/version/resourceVersion/generation,
org, datasource UID и provisioning source; сохраните исходный JSON в закрытом
рабочем каталоге для возврата. Сверьте с Git и свежим чтением перед записью;
при конкурентном изменении остановите перезапись и согласуйте diff. Используйте
существующий способ управления панелью, тот же UID/org и приватные
`boohtacord_tempo`/`boohtacord_metrics`; ACL не меняются. Read-only проверка
03.12.2026 показала для production `boohtacord-traces` тип `db`,
`provisioned=false`, версию 18. Локальный файловый provisioning в QA сам по
себе не обновит эту панель. Перед разрешённым выпуском повторно проверьте способ
управления, сохраните свежий оригинал и используйте version-aware Grafana API
или предусмотренный владельцем процесс; зафиксированная версия 18 не является токеном
для будущей записи. Любая запись в production требует отдельного разрешения.

После записи перечитайте действующий UID/org, сравните содержимое с Git; проверьте
15m/6h/24h, All/конкретный user/session/visit, старую ссылку, пустую выборку,
multiselect/escaping, refresh, trace drill-down и технические разделы. Зафиксируйте
query latency/limits, версии и очищенный screenshot. JSON lint не заменяет smoke.

Rollback: проверьте отсутствие нового конкурентного изменения, верните сохранённый
предыдущий JSON тем же provisioning/API с текущим optimistic version token,
перечитайте тот же UID/org и проверьте прежние queries. Затем повторно доставьте
кандидат и выполните readback/smoke. Не удаляйте данные Tempo или схемы БД.
Production publish/readback/rollback получают отдельные PASS/FAIL/NOT_RUN; без
доступа к окружению задача не считается полностью выполненной.

### Отдельный monitor host

Если Collector/Tempo/Prometheus работают отдельно от API/LiveKit, используйте
версионный overlay, а не host-local SFU network из основного Compose:

```sh
docker compose -f docker/observability/compose.yaml -f docker/observability/compose.remote.yaml config
```

Compose ≥2.24.4 нужен для `!override`. При доставке сохраните текущие project name
и data-volume names; overlay сохраняет image pins, loopback-only ports, limits и
retention базового файла. Он заменяет только Prometheus mounts/network и удаляет
требование внешней Docker network приложения. Используйте ту же пару файлов при
применении; перед запуском сравните rendered config с read-only baseline.

`prometheus.remote.yaml` опрашивает только application OTLP exporter `collector:8889`,
Collector self `collector:8888`, Tempo и Prometheus. Arbitrary OTLP resource metadata
не переносится через `target_info`/`otel_scope_info`. API `/metrics` и LiveKit на
другом хосте **не опрашиваются**; неподдерживаемые SFU/API alert rules не монтируются.
Частные native collectors остаются частными; их отсутствие в этом Prometheus не
заменяется OTLP автоматически или нулевыми рядами. Базовые alert files для других
поддержанных топологий не удаляются.

Эта поставка не включает новую central installation/gateway consent из #336 и
не меняет режим `local_only`. Если fresh spans отсутствовали в baseline или API
не отправляет OTLP в этот monitor, новая конфигурация не создаёт исторические
данные задним числом. Fresh synthetic stored trace, старые retained series,
no-activity, disabled exporter и datasource failure фиксируются отдельно.
