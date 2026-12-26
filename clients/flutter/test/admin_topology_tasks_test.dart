import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'admin_accessibility/fixture.dart';

const topology = ChannelTopology(
  revision: 1,
  categories: [
    ChannelCategory(
      id: 'one',
      name: 'Основная',
      channels: [
        GuildChannel(
          id: 'text',
          name: 'Форум',
          kind: ChannelKind.text,
          admissionClosed: false,
        ),
        GuildChannel(
          id: 'voice',
          name: 'Сцена',
          kind: ChannelKind.voice,
          admissionClosed: false,
        ),
      ],
    ),
    ChannelCategory(id: 'two', name: 'Архив', channels: []),
  ],
);

Finder key(String name) => find.byKey(ValueKey(name));

Future<void> tap(WidgetTester tester, String name) async {
  final item = key(name);
  await tester.ensureVisible(item);
  await tester.pumpAndSettle();
  await tester.tap(item);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'danger only targets the current channel, even after collapse or revision change',
    (tester) async {
      final api = AccessibleAdminApi()..current = topology;
      final app = await mountAdmin(
        tester,
        size: const Size(1440, 900),
        api: api,
      );
      await tap(tester, 'admin-section-tab-channels');
      await tap(tester, 'admin-topology-channel:text');
      await tap(tester, 'admin-task-danger');
      expect(find.textContaining('Текстовый канал «Форум»'), findsOneWidget);
      final archive = tester
          .widget<OutlinedButton>(
            find.widgetWithText(OutlinedButton, 'Архивировать канал'),
          )
          .onPressed!;
      await tap(tester, 'admin-task-danger');
      await tap(tester, 'admin-topology-channel:voice');
      await tap(tester, 'admin-task-danger');
      expect(find.textContaining('Голосовой канал «Сцена»'), findsOneWidget);
      expect(find.text('Архивировать канал'), findsNothing);
      archive();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      final close = tester
          .widget<OutlinedButton>(
            find.widgetWithText(OutlinedButton, 'Закрыть вход'),
          )
          .onPressed!;
      app.topology = ChannelTopology(
        revision: 2,
        categories: topology.categories,
      );
      close();
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'create target is independent and moving does not reuse a destination',
    (tester) async {
      final api = AccessibleAdminApi()..current = topology;
      await mountAdmin(tester, size: const Size(1008, 720), api: api, scale: 2);
      await tap(tester, 'admin-section-tab-channels');
      await tap(tester, 'admin-topology-channel:text');
      expect(find.text('Создать канал'), findsOneWidget);
      final create = tester.widget<DropdownButtonFormField<String>>(
        key('create-target:one'),
      );
      expect(create.decoration.labelText, 'Раздел для нового канала');
      create.onChanged!('two');
      await tester.pumpAndSettle();
      await tap(tester, 'admin-task-move');
      expect(find.textContaining('Текстовый канал «Форум»'), findsOneWidget);
      tester
          .widget<DropdownButtonFormField<String>>(key('move-target:null'))
          .onChanged!('two');
      await tester.pumpAndSettle();
      final move = find.widgetWithText(OutlinedButton, 'Перенести канал');
      expect(tester.widget<OutlinedButton>(move).onPressed, isNotNull);
      await tap(tester, 'admin-topology-channel:voice');
      expect(tester.widget<OutlinedButton>(move).onPressed, isNull);
      expect(tester.takeException(), isNull);
    },
  );
}
