import 'package:boohtacord_desktop/src/features/screen/setup/open_dialog/dialog.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_dock_button/component.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/voice_room/build/header_actions/component.dart';
import 'package:boohtacord_desktop/src/services/screen_share_quality.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'source_support.dart';

void main() {
  for (final dock in [false, true]) {
    testWidgets(
      'pointer launcher regains focus on cancel, dock=$dock',
      (tester) async {
        final native = FakeDesktopCapturer();
        addTearDown(native.close);
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: Builder(
                builder: (context) {
                  void launch() => ScreenShareSetupDialog.show(
                    context,
                    initialQuality: ScreenShareQuality.desktopDefault,
                    allowSourceSelection: true,
                    capturer: native,
                  );
                  return Row(
                    children: [
                      TextButton(
                        autofocus: true,
                        onPressed: () {},
                        child: const Text('Other'),
                      ),
                      VoiceRoomHeaderActions(onToggleShare: launch),
                      WorkspaceVoiceDockButton(
                        setupLauncher: true,
                        tooltip: 'Начать демонстрацию экрана',
                        icon: Icons.screen_share_outlined,
                        danger: false,
                        onTap: launch,
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        final trigger = find
            .byIcon(Icons.screen_share_outlined)
            .at(dock ? 1 : 0);
        final focus = Focus.of(tester.element(trigger));
        expect(focus.hasFocus, isFalse);
        await tester.tap(trigger);
        await tester.pump(const Duration(milliseconds: 350));
        native.calls.single.complete([]);
        await tester.pumpAndSettle();
        if (dock) {
          await tester.tap(find.text('Отмена'));
        } else {
          await tester.sendKeyEvent(LogicalKeyboardKey.escape);
        }
        await tester.pumpAndSettle();
        expect(find.byType(ScreenShareSetupDialog), findsNothing);
        expect(focus.hasFocus, isTrue);
      },
      variant: TargetPlatformVariant({
        TargetPlatform.windows,
        TargetPlatform.macOS,
      }),
    );
  }
}
