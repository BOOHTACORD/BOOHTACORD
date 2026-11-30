import 'package:boohtacord_desktop/src/app.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'widget_helpers/voice_entry_api.dart';

void main() {
  testWidgets('mobile drawer fits 320 dp with no channels', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);
    final state = AppState(ApiClient())
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'account-1', role: 'MEMBER')
      ..topology = const ChannelTopology(revision: 1, categories: []);
    await tester.pumpWidget(BoohtacordApp(state: state));
    await tester.pumpAndSettle();

    expect(find.text('Каналы пока не созданы.'), findsOneWidget);
    expect(find.text('Куда пойдём?'), findsNothing);
    expect(find.text('Чаты'), findsNothing);
    expect(find.text('Голос'), findsNothing);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
    debugDefaultTargetPlatformOverride = null;
  });

  testWidgets('Android mixed channel drawer fits long names at 320 dp', (
    tester,
  ) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    addTearDown(tester.view.reset);
    const textName = 'объявления-и-обновления-команды-очень-длинное-название';
    const voiceName = 'Голосовая-комната-команды-с-очень-длинным-названием';
    const textChannel = GuildChannel(
      id: 'text-320',
      name: textName,
      kind: ChannelKind.text,
      admissionClosed: false,
    );
    const voiceChannel = GuildChannel(
      id: 'voice-320',
      name: voiceName,
      kind: ChannelKind.voice,
      admissionClosed: false,
    );
    final state = AppState(VoiceEntryApi())
      ..phase = AppPhase.ready
      ..user = const SessionUser(accountId: 'account-1', role: 'MEMBER')
      ..selectedChannel = textChannel
      ..topology = const ChannelTopology(
        revision: 1,
        categories: [
          ChannelCategory(
            id: 'general-320',
            name: 'General',
            channels: [textChannel, voiceChannel],
          ),
        ],
      );
    await tester.pumpWidget(BoohtacordApp(state: state));
    await tester.pumpAndSettle();

    final drawer = find.byKey(const ValueKey('mobile-sidebar'));
    expect(drawer, findsOneWidget);
    expect(tester.getRect(drawer).width, lessThanOrEqualTo(320));
    for (final name in [textName, voiceName]) {
      final rowLabel = find.descendant(of: drawer, matching: find.text(name));
      expect(rowLabel, findsOneWidget);
      expect(tester.widget<Text>(rowLabel).overflow, TextOverflow.ellipsis);
    }
    final welcome = find.text('Добро пожаловать в #$textName');
    expect(welcome, findsOneWidget);
    await tester.ensureVisible(welcome);
    await tester.pumpAndSettle();
    expect(tester.getRect(welcome).bottom, lessThanOrEqualTo(640));
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
    debugDefaultTargetPlatformOverride = null;
  });
}
