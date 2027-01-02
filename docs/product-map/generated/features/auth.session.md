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
- cmp.flutter.native\_startup: [clients/flutter/lib/src/features/session/startup/native\_startup.dart](../../../../clients/flutter/lib/src/features/session/startup/native_startup.dart), [clients/flutter/lib/main.dart](../../../../clients/flutter/lib/main.dart)
- cmp.flutter.server\_address: [clients/flutter/lib/src/core/session/server\_address.dart](../../../../clients/flutter/lib/src/core/session/server_address.dart), [clients/flutter/lib/src/screens/auth\_server\_dialog.dart](../../../../clients/flutter/lib/src/screens/auth_server_dialog.dart), [clients/flutter/lib/src/core/session/session\_store.dart](../../../../clients/flutter/lib/src/core/session/session_store.dart), [clients/flutter/lib/src/features/session/lifecycle/server.dart](../../../../clients/flutter/lib/src/features/session/lifecycle/server.dart)
- cmp.flutter.session: [clients/flutter/lib/src/features/session/lifecycle/controller.dart](../../../../clients/flutter/lib/src/features/session/lifecycle/controller.dart)
- cmp.web.chat\_social\_hints: [clients/web/src/conversation/reactions/hints.ts](../../../../clients/web/src/conversation/reactions/hints.ts)
- cmp.web.notification\_preference\_state: [clients/web/src/notification/server\_preferences/state.ts](../../../../clients/web/src/notification/server_preferences/state.ts)
- cmp.web.realtime\_connection\_lifecycle: [clients/web/src/realtime/connection\_lifecycle/controller.ts](../../../../clients/web/src/realtime/connection_lifecycle/controller.ts), [clients/web/src/realtime/connection\_lifecycle/session\_recovery.ts](../../../../clients/web/src/realtime/connection_lifecycle/session_recovery.ts), [clients/web/src/realtime/connection\_lifecycle/attempt\_flow.ts](../../../../clients/web/src/realtime/connection_lifecycle/attempt_flow.ts), [clients/web/src/realtime/connection\_lifecycle/delivery\_failure.ts](../../../../clients/web/src/realtime/connection_lifecycle/delivery_failure.ts), [clients/web/src/realtime/connection\_lifecycle/socket\_envelope.ts](../../../../clients/web/src/realtime/connection_lifecycle/socket_envelope.ts), [clients/web/src/realtime/realtime\_event\_delivery.ts](../../../../clients/web/src/realtime/realtime_event_delivery.ts)
- cmp.web.registration\_client: [clients/web/src/identity/auth\_client.ts](../../../../clients/web/src/identity/auth_client.ts)
- cmp.web.session\_cookie: [clients/web/src/identity/session\_cookie/operation.ts](../../../../clients/web/src/identity/session_cookie/operation.ts), [clients/web/src/identity/session\_cookie/sync.ts](../../../../clients/web/src/identity/session_cookie/sync.ts), [clients/web/src/identity/current\_session.ts](../../../../clients/web/src/identity/current_session.ts)
- cmp.web.workspace: [clients/web/src/workspace/WorkspaceApp.vue](../../../../clients/web/src/workspace/WorkspaceApp.vue)
- cmp.web.workspace\_logout: [clients/web/src/workspace/logout\_flow.ts](../../../../clients/web/src/workspace/logout_flow.ts), [clients/web/src/identity/clear\_authenticated\_state.ts](../../../../clients/web/src/identity/clear_authenticated_state.ts), [clients/web/src/identity/logout\_client.ts](../../../../clients/web/src/identity/logout_client.ts)

## Связи компонентов

- cmp.web.realtime\_connection\_lifecycle → cmp.web.chat\_social\_hints (зависит от)
- cmp.web.workspace\_logout → cmp.web.notification\_preference\_state (зависит от)
- cmp.web.workspace\_logout → cmp.web.realtime\_connection\_lifecycle (зависит от)
- cmp.web.workspace\_logout → cmp.web.session\_cookie (зависит от)
