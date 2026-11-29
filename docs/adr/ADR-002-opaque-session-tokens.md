# ADR-002: непрозрачные server-side session tokens

Статус: принято.

Сервер выдаёт cryptographically random 32-byte opaque token, закодированный как base64url. Сохраняется только SHA-256 digest token; raw value отправляется один раз в secure, HTTP-only, same-site cookie и никогда не логируется и не хранится в browser storage.

Это поддерживает отзыв отдельных sessions при logout, password reset, ban и media revocation без раскрытия bearer tokens JavaScript. Cookie attributes, CSRF/Origin enforcement, session lifetime и database persistence — отдельные implementation leaves. Решение соответствует запрету browser storage из OWASP session guidance: <https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html>.

## Реализация срока жизни (2026-10-21)

Web/API-сессия не зависит от процесса API: её digest и даты активности хранятся в PostgreSQL. Сессия завершается после 30 дней бездействия или через 180 дней после выдачи — что наступит раньше. API проверяет оба срока при каждой аутентификации. Secure, HTTP-only, SameSite=Lax cookie получает `Max-Age`/`Expires` до абсолютного серверного срока; успешные запросы продлевают хранение cookie только до того же срока. При переходе на эту политику ранее выданные строки получают 180 дней от миграции для абсолютного срока, а уже неактивные более 30 дней сессии завершаются сразу.

API также обновляет persistent cookie при успешном чтении текущей сессии. Поэтому действующий браузерный session-cookie становится persistent при первом открытии web-клиента после rollout; rollout сам по себе не меняет идентификатор или состояние выданной сессии.

## Cookie-safe смена аккаунта (2026-11-28, #661)

Обычный защищённый HTTP/WS-ответ больше не переиздаёт cookie: запоздалый ответ
аккаунта A не должен заменить уже установленную cookie B. Persistent cookie с
тем же абсолютным сроком выдаётся при login и явном `/auth/session`; этот путь
сохраняет миграцию старых browser session-cookie и серверный 30/180-day контракт.
Authenticated middleware и `/auth/session` задают `Cache-Control: no-store`;
Web также запрашивает восстановление с `cache: no-store`, исключая старый HTTP-кеш.
Уже выставленная маршрутом приватная политика с директивой `no-store` сохраняется
целиком; auth-middleware не заменяет её и не ослабляет остальные privacy-заголовки.

Текущий Web сериализует cookie-changing auth/session/revoke/reset операции одним
origin Web Lock и abort-бюджетом 20 s. В неподдерживающей среде fallback ограничен
документом; cross-tab приёмка там не заявляется. Фиксированный BroadcastChannel
сигнал без идентификаторов/токенов обновляет контекст других вкладок после смены
cookie. Основание координации: [Web Locks specification](https://w3c.github.io/web-locks/).

Web logout передаёт `X-Account-ID` показанного аккаунта. Сервер сам проверяет
cookie; несовпадение даёт 409 без revoke/Set-Cookie. Guarded 204 отзывает точную
cookie-сессию без её перезаписи. Старые клиенты без заголовка сохраняют 204 с
очисткой cookie. Заголовок не предоставляет прав; Origin/ACL остаются обязательны.

## Неразличимый отказ входа (2026-11-29, #661)

Неизвестный логин, неверный пароль и заблокированный аккаунт, в том числе с
верным паролем, получают одинаковые `401 UNAUTHENTICATED` и текст
«Неверный логин или пароль», без Set-Cookie. Ответы login-handler имеют
`Cache-Control: no-store`. Origin-отказ остаётся отдельным 403.
Внутренний ErrBlocked и конечные категории счётчиков сохраняются; блокировка
не обходит failure/admission budget. Для допущенной попытки используется одно
реальное Argon2id-вычисление с теми же параметрами, включая dummy для неизвестного
логина. Это не заявление о криптографически постоянном времени ответа.
Штатные лимиты и ручной Retry-After сохраняются: запрет перед KDF не сообщает
результат проверки пароля и не продлевает окно. Клиенты уже обрабатывают 401;
старые ветви ACCOUNT_BLOCKED сохраняются для совместимости со старым API.
