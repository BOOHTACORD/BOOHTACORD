import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/voice_prejoin/member_row.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets(
    'roster supports a full profile hit area and separate actions at scale 2',
    (tester) async {
      const id = '11111111-1111-4111-8111-111111111111';
      final state = AppState(ApiClient())
        ..user = const SessionUser(accountId: 'self', role: 'MEMBER');
      addTearDown(state.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(platform: TargetPlatform.windows),
          home: Scaffold(
            body: MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2)),
              child: SizedBox(
                width: 202,
                child: VoiceRosterMemberRow(
                  state: state,
                  compact: true,
                  participant: const VoiceRosterMember(
                    accountId: id,
                    displayName: 'Никнейм с очень длинным окончанием',
                    screenSharing: true,
                    microphoneMuted: true,
                    deafened: true,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      final row = tester.getRect(
        find.byKey(const ValueKey('member-profile-trigger:$id')),
      );
      final more = tester.getRect(
        find.byKey(const ValueKey('member-actions:$id')),
      );
      expect(row.right, lessThanOrEqualTo(more.left));
      expect(row.height, greaterThan(40));
      expect(find.byTooltip('Не слышит участников'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('deafen status takes priority over microphone mute', (
    tester,
  ) async {
    final state = AppState(ApiClient());
    addTearDown(state.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: VoiceRosterMemberRow(
            state: state,
            participant: const VoiceRosterMember(
              accountId: 'account-1',
              displayName: 'Мика',
              screenSharing: false,
              microphoneMuted: true,
              deafened: true,
            ),
          ),
        ),
      ),
    );
    expect(find.byIcon(Icons.headset_off), findsOneWidget);
    expect(find.byIcon(Icons.mic_off_outlined), findsNothing);
    expect(find.byTooltip('Не слышит участников'), findsOneWidget);
  });
}
