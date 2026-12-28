import 'package:boohtacord_desktop/src/features/screen/capabilities/notice.dart';
import 'package:boohtacord_desktop/src/features/screen/capabilities/preflight.dart';
import 'package:boohtacord_desktop/src/features/voice/lifecycle/types.dart';
import 'package:boohtacord_desktop/src/features/voice/roster_state/controller.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/connection_status/component.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'uiux_2026/capture_support.dart';

void main() {
  for (final width in [1008.0, 1440.0]) {
    testWidgets('separate voice admission from recovery at $width', (t) async {
      await loadUiuxVisualCaptureFonts();
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = Size(width, 768);
      addTearDown(t.view.reset);
      final root = GlobalKey();
      for (final phase in [
        VoicePhase.joining,
        VoicePhase.reconnecting,
        VoicePhase.listener,
      ]) {
        await t.pumpWidget(
          RepaintBoundary(
            key: root,
            child: MaterialApp(
              theme: guildTheme().copyWith(platform: TargetPlatform.windows),
              debugShowCheckedModeBanner: false,
              home: MediaQuery(
                data: MediaQueryData(
                  size: Size(width, 768),
                  textScaler: TextScaler.linear(width == 1008 ? 2 : 1),
                ),
                child: Scaffold(
                  body: Center(
                    child: SizedBox(
                      width: width - 48,
                      child: Row(
                        children: [
                          SizedBox(
                            width: 248,
                            child: WorkspaceConnectionStatus(
                              chatConnected: false,
                              chatConnecting: false,
                              voicePhase: phase,
                              rosterPhase: VoiceRosterPhase.stale,
                              rosterRetained: true,
                              lastUpdatedAt: null,
                              rosterCanRetry: false,
                              onRetryChat: () {},
                              onRetryRoster: () {},
                            ),
                          ),
                          Expanded(
                            child: ScreenCapabilityNotice(
                              capability: ScreenPreflight.detect(
                                platform: TargetPlatform.windows,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await t.pumpAndSettle();
        await captureUiuxBoundary(
          t,
          find.byKey(root),
          fileName: 'status-${width.toInt()}-${phase.name}.png',
          pixelRatio: 1,
        );
        expect(find.text('Чат обновляется'), findsOneWidget);
        expect(find.text('Состав устарел'), findsOneWidget);
        expect(
          find.text(switch (phase) {
            VoicePhase.joining =>
              width == 1008
                  ? 'Входим в голосовой канал'
                  : 'Подключаемся к голосовому каналу',
            VoicePhase.reconnecting =>
              width == 1008
                  ? 'Возвращаем голосовую связь'
                  : 'Восстанавливаем голосовое соединение',
            _ => 'Голос подключён',
          }),
          findsOneWidget,
        );
        expect(find.textContaining('loopback'), findsNothing);
      }
    });
  }
}
