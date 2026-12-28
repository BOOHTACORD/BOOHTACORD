import 'package:boohtacord_desktop/src/widgets/participant_volume/menu.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('personal volume supports Home, End, arrows and button focus', (
    t,
  ) async {
    final level = ValueNotifier(135);
    addTearDown(level.dispose);
    var previous = 135;
    await t.pumpWidget(
      MaterialApp(
        theme: ThemeData(platform: TargetPlatform.windows),
        home: Scaffold(
          body: Center(
            child: ValueListenableBuilder<int>(
              valueListenable: level,
              builder: (_, value, _) => ParticipantVolumeMenu(
                name: 'Борис',
                volume: value,
                restoreLevel: previous,
                onChanged: (v) {
                  if (v > 0) previous = v;
                  level.value = v;
                },
                onChangeEnd: () {},
              ),
            ),
          ),
        ),
      ),
    );
    Future<void> key(LogicalKeyboardKey key) async {
      await t.sendKeyEvent(key);
      await t.pumpAndSettle();
    }

    await t.tap(find.byTooltip('Настройки громкости Борис'));
    await t.pumpAndSettle();
    await key(LogicalKeyboardKey.end);
    expect(level.value, 200);
    await key(LogicalKeyboardKey.arrowLeft);
    expect(level.value, 199);
    await key(LogicalKeyboardKey.home);
    expect(level.value, 0);
    await key(LogicalKeyboardKey.tab);
    await key(LogicalKeyboardKey.enter);
    expect(level.value, 199);
    await key(LogicalKeyboardKey.space);
    expect(level.value, 0);
    await key(LogicalKeyboardKey.tab);
    await key(LogicalKeyboardKey.space);
    expect(level.value, 100);
    await key(LogicalKeyboardKey.escape);
    expect(find.byType(Slider), findsNothing);
  });
}
