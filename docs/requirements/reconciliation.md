# Сверка требований — 2026-11-30

База сверки: master `c97841f281dc4d2e36c15356f42eee5cbc2d20e6`.
Это перечень устранённых противоречий и границ знания, не отчёт о новой
приёмке media или production. Нормативный владелец — [current](current.md).

| Расхождение | Статус / основание | Сопоставление с исходниками и доказательством |
| --- | --- | --- |
| Личный Downloads-файл требовался при bootstrap; Linux принимал только индекс | Заменено по #873: обязательный repo snapshot + текущие amendments; личный файл лишь optional provenance | [verifier](../../tools/verify/spec_traceability/verify.py), [preflight](../../tools/ci/preflight/related_checks.py); исходный индекс/39 ID сохранены |
| SPEC исключал iOS, а owner-requested runner и установки есть | Заменено только исключение разработки/установки, не утверждён public release | [iOS source/status](../clients/ios/README.md), [platform boundaries](../clients/versions.md); физические сценарии из #62/#132/#303 и #518 не закрыты |
| Push был исключён в SPEC/ADR-006 | Заменено ADR-030 в его consent/ACL границах | [решение](../adr/ADR-030-addressed-background-notifications.md); наличие common notification кода не доказывает APNs/FCM/Web Push доставку на устройствах |
| Voice architecture требовала ручной rejoin после SDK exhaustion | Заменено исходным REQ-VOICE-03 / #648 | [Web recovery](../../clients/web/src/voice/connection_state/recovery.ts), [Flutter recovery](../../clients/flutter/lib/src/features/voice/connection_close/recovery.dart), [точные проверки и ограничения](../../evidence/voice/issue648-recovery-2026-11-30.md) |
| ADR-014 v0.1/no DeepFilter и ADR-032 proposal расходились с принятым объёмом #687 | Частично заменено / proposal заменён ADR-033: v0.2/DFN3/Auto в Web/Windows; AEC/AGC, privacy и Apple fallback сохраняются | [доставка #687](../../evidence/noise-suppression/production-engines-2026-11-15/README.md); полная акустическая, blind speech и soak приёмка остаются открыты |
| Общий запрет recording блокировал принятый Windows-запрос | Узкое исключение #849; остальные запреты действуют | [scope](amendments.md), WREC-01…08 / R01…R30 в [#849](https://github.com/BOOHTACORD/BOOHTACORD/issues/849) — открытый work item, не реализованная capability |
| SSE history и текущий application WS могли читаться как два решения | ADR-015 SSE superseded; ADR-031 действует, cutover/release acceptance отдельно | [ADR-031](../adr/ADR-031-application-realtime-websocket.md), [#689](https://github.com/BOOHTACORD/BOOHTACORD/issues/689); исторические SSE evidence не переписаны |
| GitVerse/local-source build описывались как текущий delivery | ADR-010 заменён ADR-011; source-build части ADR-011 заменены signed-bundle ADR-012 | [ADR-012](../adr/012-prebuilt-signed-server-releases.md#implementation-result--2026-10-02) содержит конкретный production receipt; он не подтверждает текущий master или новый rollout |
| Original v1.0 исключал reactions/archive UI и поздние opt-in интеграции | Действуют адресные owner-confirmed ADR, перечисленные в amendments | ACL/DM/no-backup/one-guild не расширены; ни сам source, ни карта продукта не утверждают scope |
| Original REQ-ADMIN-01 запрещал MEMBER создавать/удалять каналы | Заменена только согласованная владельцем модель шести role permissions | [Основание и границы согласования](../features/role-permissions-and-channel-management-v1.md), RP-001…012 в backlog, текущий README; две роли, отсутствие creator ownership и admin-only остальные действия сохраняются |
| ADR карты продукта всё ещё был помечен предложением | Действует для реализации по явному запросу владельца #688; статус исправлен по запросу, а не по существованию кода | [Owner scope #688](https://github.com/BOOHTACORD/BOOHTACORD/issues/688), [ADR карты](../adr/ADR-032-product-map-authority.md); это не подтверждает какой-либо отдельный артефакт/runtime |

## Неизвестное и незакрытые gates

- Исходный `source/project-development.md` и пять раундов опроса отдельно не
  восстановлены. Доступно само ТЗ с совпадающим ранее сохранённым SHA-256.
  Не приписываем отсутствующим исходникам новые сведения.
- ADR-017 остаётся conditional proposal; его продвижение не выводится из
  реализации. При работе с новым сетевым профилем нужно установить применимое
  принятое решение. Принятый дизайн карты не подтверждает конкретный runtime
  или происхождение исторического артефакта без отдельной записи evidence.
- Scope разработки iOS определён запросом владельца и #873; публичный
  release/support matrix и реальные device gates не выводятся из runner.
- #648, #689, #785, #835 сохраняют свои незавершённые критерии; Windows/Linux
  document checks не закрывают background audibility, Apple hardware,
  capacity, observability/production или rollback.
- Сведения о поставках в архиве привязаны к датам/SHA. Актуальный деплой
  проверяется отдельно по точному installed receipt и runtime; здесь его нет.

## Механическая проверка и ручная ответственность

Manifest хранит revision и decision replacement edges, исходный индекс —
исторический SHA и REQ. Валидатор проверяет существование/ссылки, неизменность
оригинала, 39 текстовых секций, backlog coverage и 10 CAP, совместимость
статусов/замен. Это не semantic approval и не выполнение требований.
Новый amendment требует человеческого основания решения, тестов и evidence
применимого уровня. Изменение ссылок/ID не заменяет этой проверки.
