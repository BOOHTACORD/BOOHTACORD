# Участники демонстрации

ID: `screen.viewer.compact_participants`

Описание: Active stream video uses the available stage height. Participant and watcher details open in a compact, dismissible panel over the video, including in fullscreen; ending the stream preserves the existing participant footer.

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

- cmp.backend.screen\_preview\_egress: [backend/internal/media/screen\_preview/livekit/egress.go](../../../../backend/internal/media/screen_preview/livekit/egress.go), [backend/internal/media/screen\_preview/livekit/egress\_ensure.go](../../../../backend/internal/media/screen_preview/livekit/egress_ensure.go), [backend/internal/media/screen\_preview/livekit/egress\_latest.go](../../../../backend/internal/media/screen_preview/livekit/egress_latest.go), [backend/internal/media/screen\_preview/livekit/egress\_paths.go](../../../../backend/internal/media/screen_preview/livekit/egress_paths.go), [backend/internal/media/screen\_preview/livekit/egress\_reconcile.go](../../../../backend/internal/media/screen_preview/livekit/egress_reconcile.go), [backend/internal/media/screen\_preview/livekit/egress\_service.go](../../../../backend/internal/media/screen_preview/livekit/egress_service.go), [backend/internal/media/screen\_preview/livekit/egress\_stop.go](../../../../backend/internal/media/screen_preview/livekit/egress_stop.go), [backend/internal/media/screen\_preview/livekit/egress\_reconcile\_stop.go](../../../../backend/internal/media/screen_preview/livekit/egress_reconcile_stop.go), [deploy/screen-preview-storage-init.sh](../../../../deploy/screen-preview-storage-init.sh), [backend/internal/media/screen\_preview/invalidate.go](../../../../backend/internal/media/screen_preview/invalidate.go), [backend/internal/media/screen\_preview/capture\_poll.go](../../../../backend/internal/media/screen_preview/capture_poll.go), [backend/internal/media/screen\_preview/capture\_metrics.go](../../../../backend/internal/media/screen_preview/capture_metrics.go)
- cmp.flutter.participant\_presentation: [clients/flutter/lib/src/screens/workspace\_ui/voice\_participant\_card/build/participant\_details/identity.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/voice_participant_card/build/participant_details/identity.dart), [clients/flutter/lib/src/screens/workspace\_ui/voice\_participant\_room/build/status.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/voice_participant_room/build/status.dart)
- cmp.flutter.screen\_participants: [clients/flutter/lib/src/screens/workspace\_ui/voice\_viewer\_participants\_menu.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/voice_viewer_participants_menu.dart)
- cmp.flutter.voice\_roster: [clients/flutter/lib/src/screens/workspace\_ui/voice\_participant\_room/build/participants/handler.dart](../../../../clients/flutter/lib/src/screens/workspace_ui/voice_participant_room/build/participants/handler.dart)
- cmp.web.screen\_participants: [clients/web/src/voice/ScreenViewerParticipantStrip.vue](../../../../clients/web/src/voice/ScreenViewerParticipantStrip.vue)
- cmp.web.screen\_preview\_badges: [clients/web/src/design/voice\_preview\_badges.css](../../../../clients/web/src/design/voice_preview_badges.css)
- cmp.web.screen\_preview\_reader: [clients/web/src/voice/screen\_preview/reader\_polling.cases.ts](../../../../clients/web/src/voice/screen_preview/reader_polling.cases.ts), [clients/web/src/voice/screen\_preview/reader.ts](../../../../clients/web/src/voice/screen_preview/reader.ts), [clients/web/src/voice/screen\_preview/reader\_visibility\_control.ts](../../../../clients/web/src/voice/screen_preview/reader_visibility_control.ts)
