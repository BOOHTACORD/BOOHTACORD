# Вход и сессии

ID: `auth.session`

Описание: Login/logout/reset and session restore use the same ACL; temporary network failure does not expire the account.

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

- cmp.backend.login\_boundary: [backend/internal/app/auth\_routes/login\_boundary.go](../../../../backend/internal/app/auth_routes/login_boundary.go), [backend/internal/identity/login\_user/api/boundary.go](../../../../backend/internal/identity/login_user/api/boundary.go), [backend/internal/identity/login\_user/api/unavailable.go](../../../../backend/internal/identity/login_user/api/unavailable.go)
- cmp.backend.logout\_account\_guard: [backend/internal/identity/logout\_user/api/http\_handler.go](../../../../backend/internal/identity/logout_user/api/http_handler.go), [backend/internal/identity/logout\_user/api/account\_guard.go](../../../../backend/internal/identity/logout_user/api/account_guard.go)
- cmp.backend.realtime\_auth\_response: [backend/internal/identity/authenticate\_session/api/realtime\_unavailable.go](../../../../backend/internal/identity/authenticate_session/api/realtime_unavailable.go)
- cmp.backend.session\_cookie\_policy: [backend/internal/identity/authenticate\_session/api/middleware.go](../../../../backend/internal/identity/authenticate_session/api/middleware.go), [backend/internal/identity/authenticate\_session/api/cache\_control.go](../../../../backend/internal/identity/authenticate_session/api/cache_control.go)
- cmp.backend.session\_dependency\_failure: [backend/internal/identity/authenticate\_session/service.go](../../../../backend/internal/identity/authenticate_session/service.go), [backend/internal/identity/authenticate\_session/api/session\_unavailable.go](../../../../backend/internal/identity/authenticate_session/api/session_unavailable.go)
- cmp.backend.upload\_commit\_session: [backend/internal/storage/authorize\_upload\_commit/session.go](../../../../backend/internal/storage/authorize_upload_commit/session.go), [backend/internal/storage/finalize\_staged\_text\_attachment/postgres/repository.go](../../../../backend/internal/storage/finalize_staged_text_attachment/postgres/repository.go), [backend/internal/storage/finalize\_staged\_direct\_message\_attachment/postgres/repository.go](../../../../backend/internal/storage/finalize_staged_direct_message_attachment/postgres/repository.go)
- cmp.flutter.session: [clients/flutter/lib/src/features/session/lifecycle/controller.dart](../../../../clients/flutter/lib/src/features/session/lifecycle/controller.dart)
- cmp.web.session\_cookie: [clients/web/src/identity/session\_cookie/operation.ts](../../../../clients/web/src/identity/session_cookie/operation.ts), [clients/web/src/identity/session\_cookie/sync.ts](../../../../clients/web/src/identity/session_cookie/sync.ts)
- cmp.web.workspace: [clients/web/src/workspace/WorkspaceApp.vue](../../../../clients/web/src/workspace/WorkspaceApp.vue)
