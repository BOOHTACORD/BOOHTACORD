# Просмотр демонстрации

ID: `screen.viewer.commands`

Описание: A selected stream stays mounted across text, DM and workspace navigation within the active voice lease and opens in the mini-player automatically; returning to voice hands the renderer back, fullscreen exit preserves viewing, and stop unsubscribes remote video/audio without leaving voice.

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

- cmp.flutter.screen\_capture\_lifecycle: [clients/flutter/lib/src/features/screen/lifecycle/capture\_state.dart](../../../../clients/flutter/lib/src/features/screen/lifecycle/capture_state.dart), [clients/flutter/lib/src/features/screen/lifecycle/failure.dart](../../../../clients/flutter/lib/src/features/screen/lifecycle/failure.dart)
- cmp.flutter.screen\_share\_setup: [clients/flutter/lib/src/features/screen/setup/open\_dialog/desktop\_content.dart](../../../../clients/flutter/lib/src/features/screen/setup/open_dialog/desktop_content.dart), [clients/flutter/lib/src/screens/workspace\_ui/show\_screen\_share\_setup/launcher\_focus.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/show_screen_share_setup/launcher_focus.dart)
- cmp.flutter.screen\_viewer: [clients/flutter/lib/src/screens/screen\_fullscreen\_overlay.dart](../../../../clients/flutter/lib/src/screens/screen_fullscreen_overlay.dart)
- cmp.web.screen\_viewer: [clients/web/src/voice/livekit\_screen\_viewer\_adapter.ts](../../../../clients/web/src/voice/livekit_screen_viewer_adapter.ts), [clients/web/src/voice/livekit\_screen\_viewer\_recovery.ts](../../../../clients/web/src/voice/livekit_screen_viewer_recovery.ts), [clients/web/src/voice/livekit\_screen\_viewer\_types.ts](../../../../clients/web/src/voice/livekit_screen_viewer_types.ts), [clients/web/src/voice/screen\_viewer\_cards.ts](../../../../clients/web/src/voice/screen_viewer_cards.ts), [clients/web/src/voice/screen\_viewer\_controller.ts](../../../../clients/web/src/voice/screen_viewer_controller.ts), [clients/web/src/voice/screen\_viewer\_lifecycle.ts](../../../../clients/web/src/voice/screen_viewer_lifecycle.ts), [clients/web/src/voice/screen\_viewer\_reconnect.ts](../../../../clients/web/src/voice/screen_viewer_reconnect.ts), [clients/web/src/voice/screen\_viewer\_reconnect\_fixture.ts](../../../../clients/web/src/voice/screen_viewer_reconnect_fixture.ts), [clients/web/src/voice/screen\_viewer\_retry.ts](../../../../clients/web/src/voice/screen_viewer_retry.ts), [clients/web/src/voice/screen\_viewer\_selection.ts](../../../../clients/web/src/voice/screen_viewer_selection.ts), [clients/web/src/voice/viewer\_roster\_names.ts](../../../../clients/web/src/voice/viewer_roster_names.ts)
- cmp.web.workspace: [clients/web/src/workspace/WorkspaceApp.vue](../../../../clients/web/src/workspace/WorkspaceApp.vue)
