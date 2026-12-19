# Диагностика screen share QoE — источники и свежесть

Область применения — [#835](https://github.com/BOOHTACORD/BOOHTACORD/issues/835)
и [#662](https://github.com/BOOHTACORD/BOOHTACORD/issues/662).
Операторский дашборд [Media QoE](../../docker/observability/dashboards/media-qoe.json)
имеет UID `boohtacord-media-qoe` и использует OTLP-популяцию.

## Выбор источника

`POST /api/v1/voice/screen-metrics` проверяет сессию, формат отчёта
и активную аренду, когда клиент передаёт `voice_lease_id`. После успешной
проверки handler вызывает private recorder и OTLP aggregate на основании
одного отчёта. Отчёт `connection` учитывается отдельно в трассах, без
screen QoE histogram/counter в этих двух источниках. HTTP 204 подтверждает
приём handler. Доставку OTLP-сэмплов в Collector и Prometheus проверяют отдельно.

- Для текущего качества, age, состояния и распределений используйте
  дашборд Media QoE и `boohtacord_media_*` из `boohtacord-otel-metrics`.
  OTLP разделяет `fresh` (age ≤ 5000 мс), `stale` и `legacy` (age неизвестен).
  Значения `stale` учитываются в счётчиках доступности, а не в гистограммах
  качества. Отдельная гистограмма sample age содержит известные age всех классов.
- Private API `/metrics` сохраняет `voice_platform_client_screen_*` для
  диагностики принятия отчётов на конкретном экземпляре API. В текущих
  `prometheus.yaml` и `prometheus.remote.yaml` API scrape отсутствует.
  При необходимости используйте разрешённое частное чтение `/metrics` того же
  экземпляра или существующий private Prometheus, если он уже собирает API.
  Не открывайте endpoint публично и не меняйте конфигурацию scrape ради приёмки.
- Два пространства имён пересекаются по отчётам. Используйте один источник
  для каждого подсчёта; запрещено суммировать native и OTLP counters или
  объединять их histogram buckets. Их labels, границы buckets и правила
  включения сэмплов различаются. Даже одинаковые суммы не доказывают
  независимые потоки наблюдения.

## Карта private метрик

`_bucket`, `_count`, `_sum` относятся к histogram с указанным базовым именем.
Все перечисленные private ряды используют `platform,direction`; дополнительные
labels указаны в таблице. В native histogram попадают переданные валидные числа,
включая отчёты со старым или неизвестным sample age.

| Private API metric | Диагностическое назначение и OTLP-представление |
| --- | --- |
| `voice_platform_client_screen_reports_total` | Принятые sender/receiver отчёты, label `state`. OTLP `boohtacord_media_reports_total` разбивает их по `freshness` (панель 15). |
| `voice_platform_client_screen_fps` | FPS, label `kind` = encoded/decoded/presented. OTLP `boohtacord_media_fps_bucket`, `stage`, панель 2. |
| `voice_platform_client_screen_bitrate_kbps` | Килобиты в секунду, OTLP `boohtacord_media_bitrate_kbps_bucket`, панель 7. |
| `voice_platform_client_screen_rtt_ms` | Измеренный клиентом RTT в мс, OTLP `boohtacord_media_rtt_milliseconds_bucket`, панель 8. |
| `voice_platform_client_screen_jitter_ms` | Jitter в мс, OTLP `boohtacord_media_jitter_milliseconds_bucket`, панель 9. |
| `voice_platform_client_screen_packet_loss_percent` | Процент потери в парном окне, OTLP `boohtacord_media_packet_loss_percent_bucket`, панель 10. |
| `voice_platform_client_screen_packet_loss_window_ms` | Длительность окна потери в мс, OTLP `boohtacord_media_packet_loss_window_milliseconds_bucket`, панель 11. |
| `voice_platform_client_screen_dropped_frames` | Histogram значения `dropped_frames` в отчёте. Текущие Web и Flutter receivers отправляют разность двух совместимых stats samples. OTLP `boohtacord_media_dropped_frames_bucket`, панель 12. Окно может различаться или быть неизвестным для legacy; агрегация даёт распределение числа кадров на сэмпл. |
| `voice_platform_client_screen_sample_age_ms` | Возраст измерения в момент приёма в мс, OTLP `boohtacord_media_sample_age_milliseconds_bucket`, панель 28. |
| `voice_platform_client_screen_target_shortfall_percent` | Label `kind` = fps/resolution. Native вычисляет процент недобора FPS (presented с decoded fallback для receiver) и высоты кадра. OTLP `boohtacord_media_fps_target_ratio_bucket` по отдельным стадиям (панель 4) и `boohtacord_media_resolution_target_ratio_bucket` по короткой стороне (панель 6). Эти формулы различаются, особенно при портретном кадре. |
| `voice_platform_client_screen_quality_total` | Только переданный непустой `quality`. OTLP `boohtacord_media_connection_quality_reports_total` включает `unreported` для отсутствующего значения в non-stale отчёте (панель 17). |
| `voice_platform_client_screen_adaptation_total` | Только переданный непустой `reason`. OTLP `boohtacord_media_adaptation_reports_total` включает `unreported` для отсутствующего значения в non-stale отчёте (панель 18). |
| `voice_platform_client_screen_collection_state_total` | Только переданный `state` сбора статистики: active, inactive, sdk_paused, hidden, reconnecting, unavailable, stale, unknown, no_subscriber. Независим от source age. Операторское чтение private счётчика или `span.media.collection_state` в защищённой панели 24; `boohtacord_media_field_reports_total` (панель 16) показывает доступность полей, а не этот enum. |
| `voice_platform_client_screen_last_report_timestamp_seconds` | Unix seconds получения последнего отчёта. Private gauge хранит последний timestamp до перезапуска, поэтому возраст может расти при прекращении отчётов. OTLP `boohtacord_media_report_received_seconds`, `boohtacord_media_sample_age_known`, `boohtacord_media_sample_age_seconds` и `boohtacord_media_sample_age_at_receipt_seconds` разделяют receipt age, наличие source age и возраст измерения (панели 13–14). |

## Действия при расхождении

1. Проверьте `/api/v1/voice/screen-metrics` по счётчикам HTTP operation
   `screen_report` в Incidents. Ошибки валидации/ACL/lease и принятый report
   анализируйте раздельно. Панель 26 Media QoE имеет собственную scope
   серверного screen telemetry relay. Приём relay не подтверждает отображение кадра.
2. На частном API endpoint проверьте наличие `voice_platform_client_screen_reports_total`
   и timestamp конкретной `platform,direction` на одном экземпляре. Для разрешённого
   private scrape используйте возраст `time() - voice_platform_client_screen_last_report_timestamp_seconds`.
   Отсутствие ряда означает отсутствие наблюдения. Последний receipt не подтверждает
   свежесть исходного измерения. Сравните source age и collection state в их отдельных рядах.
3. В текущем OTLP datasource используйте report rate по классу freshness, например
   `sum by(platform,direction,state,freshness) (rate(boohtacord_media_reports_total{job="boohtacord-otel-metrics"}[5m]))`.
   Если native receipt растёт, а OTLP series отсутствуют, проверьте scrape/Collector
   по [инструкции доставки](telemetry-delivery-triage.md). Не интерпретируйте
   histogram rate как частоту dropped frames. Для cumulative `_count` счётчика
   `rate()` даёт частоту наблюдений; p95 по bucket описывает значение на сэмпл.
4. Для отдельного сбора/сессии переходите в защищённую панель 24 и существующий
   Traces. Идентификаторы не входят в Prometheus labels. Не переносите account,
   room, session, raw URL, token или содержимое экрана в публичные логи и артефакты.
   Отчёт об captured/encoded/decoded/presented FPS указывает измеренную стадию. captured — интервал счётчика кадров WebRTC media-source до кодирования; capture_fps остаётся настройкой MediaStreamTrack. Из него
   нельзя вывести способность железа, качество конкретного зрителя без
   корреляции или физическую приёмку.

Source verification сопоставляет `report_client_screen/api`, `http_metrics`
и `report_client_screen/aggregate`. Проверка handler с private metric scrape и
OTel SDK reader покрывает расхождение свежего и stale отчётов. Это локальные
границы производящих SDK; наличие рядов в развёрнутом хранилище, актуальная
доставка и действия оператора требуют самостоятельной проверки.

Для серверного учёта аудитории откройте Traces, панель 84 «Демонстрация
экрана · изменения аудитории». Выберите пользователя и сессию. PUT/DELETE
показывают изменение учёта, а GET — очистку при обнаружении отсутствующей
публикации. Повторный heartbeat и poll без изменения состояния исключены.
Переходы доступны в sampled trace history, запросы с отказом — в общей
истории HTTP. TTL и фоновые очистки могут не иметь HTTP trace. Диагностику
реально представленных кадров ведите отдельно по источникам Media QoE.
