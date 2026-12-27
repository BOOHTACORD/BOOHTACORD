import 'dart:async';

import 'package:boohtacord_desktop/src/features/workspace/navigation/density/owner.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/channel_row/component.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/navigation_density/preference.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test(
    'density respects origin, account, invalid values and delayed reads',
    () async {
      final owner = NavigationDensityOwner();
      addTearDown(owner.dispose);
      await owner.bind('a', 'https://one.invalid');
      expect(owner.value.minimum, 40);
      await owner.choose(NavigationDensity.compact);
      expect(owner.value.minimum, 32);
      await owner.bind('b', 'https://one.invalid');
      expect(owner.value, NavigationDensity.regular);
      await owner.bind('a', 'https://two.invalid');
      expect(owner.value, NavigationDensity.regular);
      await owner.bind('a', 'https://one.invalid:443/path');
      expect(owner.value, NavigationDensity.compact);
      final store = await SharedPreferences.getInstance();
      final pending = Completer<SharedPreferences>();
      final slow = NavigationDensityOwner(storage: () => pending.future);
      addTearDown(slow.dispose);
      final old = slow.bind('a', 'https://one.invalid');
      final fresh = slow.bind('b', 'https://one.invalid');
      pending.complete(store);
      await Future.wait([old, fresh]);
      expect(slow.value, NavigationDensity.regular);
      await store.setString(store.getKeys().single, 'broken');
      owner.clear();
      await owner.bind('a', 'https://one.invalid');
      expect(owner.value, NavigationDensity.regular);
    },
  );

  testWidgets('changing density keeps the top channel in view', (tester) async {
    final state = AppState(ApiClient())
      ..user = const SessionUser(accountId: 'member', role: 'MEMBER');
    final scroll = ScrollController();
    addTearDown(state.dispose);
    addTearDown(scroll.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(platform: TargetPlatform.windows),
        home: Scaffold(
          body: Column(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  controller: scroll,
                  child: Column(
                    children: [
                      for (var i = 0; i < 32; i++)
                        WorkspaceChannelRow(
                          state: state,
                          channel: GuildChannel(
                            id: 'id$i',
                            name: 'Channel $i',
                            kind: ChannelKind.text,
                            admissionClosed: false,
                          ),
                          selected: i == 3,
                          voiceConnected: false,
                          onTap: () => fail('no channel navigation expected'),
                        ),
                    ],
                  ),
                ),
              ),
              NavigationDensityPreference(state: state),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    scroll.jumpTo(133);
    await tester.pumpAndSettle();
    final selected = find.byKey(const ValueKey('workspace-channel-row:id3'));
    final top = tester.getTopLeft(selected).dy;
    expect(tester.getSize(selected).height, 40);
    await tester.tap(find.text('Компактная'));
    await tester.pumpAndSettle();
    expect(tester.getSize(selected).height, 32);
    expect(tester.getTopLeft(selected).dy, top);
  });

  test('unavailable storage keeps the choice for this session', () async {
    final owner = NavigationDensityOwner(
      storage: () async => throw StateError('unavailable'),
    );
    addTearDown(owner.dispose);
    await owner.bind('member', 'https://one.invalid');
    await owner.choose(NavigationDensity.compact);
    expect(owner.memoryOnly, isTrue);
    expect(owner.value, NavigationDensity.compact);
    owner.clear();
    expect(owner.value, NavigationDensity.regular);
  });
}
