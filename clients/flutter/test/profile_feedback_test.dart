import 'dart:async';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/screens/profile_screen.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/member_profile_popover/component.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' show RemoteParticipant;

class _Peer extends Fake implements RemoteParticipant {
  @override
  String get sid => 'session';
}

class _State extends AppState {
  _State(super.api) {
    user = const SessionUser(accountId: 'owner', role: 'ADMINISTRATOR');
  }

  final peer = _Peer();

  @override
  RemoteParticipant? voiceParticipantForAccount(String id) => peer;

  @override
  int? participantVolume(RemoteParticipant participant) => 75;

  @override
  GuildChannel? get voiceChannel => const GuildChannel(
    id: 'room',
    name: 'Room',
    kind: ChannelKind.voice,
    admissionClosed: false,
  );
}

class _Api extends ApiClient {
  final kicks = <Completer<int>>[];
  int reads = 0;
  int checks = 0;
  int ownReads = 0;

  @override
  Future<OwnProfile> ownProfile() async {
    ownReads++;
    return const OwnProfile(
      accountId: 'owner',
      login: 'owner',
      displayName: 'Owner',
      role: 'ADMINISTRATOR',
    );
  }

  @override
  Future<GuildMember> memberProfile(String accountId) async {
    reads++;
    return GuildMember(
      id: accountId,
      login: 'peer',
      displayName: accountId,
      role: 'MEMBER',
      presence: MemberPresence.unknown,
    );
  }

  @override
  Future<int> kickAdminVoiceParticipant(String accountId) {
    final request = Completer<int>();
    kicks.add(request);
    return request.future;
  }

  @override
  Future<List<VoiceRoomRoster>> voiceParticipants() async {
    checks++;
    return const [
      VoiceRoomRoster(
        channelId: 'room',
        participants: [
          VoiceRosterMember(
            accountId: 'target',
            displayName: 'Peer',
            screenSharing: false,
            microphoneMuted: true,
          ),
        ],
      ),
    ];
  }
}

Future<void> _card(
  WidgetTester tester,
  _State state, [
  String id = 'target',
]) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: Center(
          child: WorkspaceMemberProfilePopover(
            state: state,
            memberId: id,
            width: 288,
            onClose: () {},
            onOpenDirectMessage: (_) {},
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _kick(
  WidgetTester tester, [
  String label = 'Отключить от голоса',
]) async {
  await tester.tap(find.text(label));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Отключить'));
  // The pending request intentionally keeps the progress bar animating.
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 350));
  await tester.pump();
  final pending = find.widgetWithText(FilledButton, 'Отключаем…');
  expect(tester.widget<FilledButton>(pending).onPressed, isNull);
}

void main() {
  late _Api api;
  late _State state;
  setUp(() {
    api = _Api();
    state = _State(api);
    addTearDown(state.dispose);
  });

  testWidgets('own load retry keeps cached profile and draft visible', (
    tester,
  ) async {
    state.profileLoadError = 'Ошибка профиля';
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AnimatedBuilder(
            animation: state,
            builder: (_, _) => ProfileScreen(state: state),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Повторить загрузку профиля'));
    await tester.pumpAndSettle();
    expect(api.ownReads, 1);
    expect(find.text('Owner'), findsWidgets);
    await tester.enterText(find.byType(TextField).first, 'draft');
    state.profileLoadError = 'Ошибка обновления';
    state.notifyListeners();
    await tester.pumpAndSettle();
    expect(find.text('draft'), findsOneWidget);
    expect(find.text('Повторить загрузку профиля'), findsOneWidget);
  });

  testWidgets(
    'kick 503 keeps identity, DM and volume, retry never reloads profile',
    (tester) async {
      await _card(tester, state);
      final kick = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Отключить от голоса'),
      );
      kick.focusNode!.requestFocus();
      await tester.pump();
      await _kick(tester);
      expect(find.text('Отключить от голоса'), findsNothing);
      api.kicks.single.completeError(const ApiFailure('Busy', status: 503));
      await tester.pumpAndSettle();
      expect(kick.focusNode!.hasFocus, isTrue);
      for (final text in ['@peer', 'Сообщение', '75%']) {
        expect(find.text(text), findsOneWidget);
      }
      await _kick(tester, 'Повторить отключение');
      expect(api.reads, 1);
      expect(api.kicks, hasLength(2));
      api.kicks.last.complete(1);
      await tester.pumpAndSettle();
      expect(find.textContaining('отозвано'), findsOneWidget);
    },
  );

  testWidgets(
    'unknown result requires roster read and new confirmation, 403 blocks retry',
    (tester) async {
      await _card(tester, state);
      await _kick(tester);
      api.kicks.single.completeError(TimeoutException('timeout'));
      await tester.pumpAndSettle();
      expect(find.text('Повторить отключение'), findsNothing);
      await tester.tap(find.text('Проверить состояние'));
      await tester.pumpAndSettle();
      expect(api.checks, 1);
      expect(api.kicks, hasLength(1));
      await _kick(tester, 'Повторить отключение');
      api.kicks.last.completeError(const ApiFailure('Denied', status: 403));
      await tester.pumpAndSettle();
      expect(find.text('Повторить отключение'), findsNothing);
      expect(find.text('Отключить от голоса'), findsNothing);
      expect(find.text('@peer'), findsOneWidget);
    },
  );

  testWidgets('409 requires a check, actor change retires pending result', (
    tester,
  ) async {
    await _card(tester, state);
    await _kick(tester);
    api.kicks.single.completeError(const ApiFailure('Conflict', status: 409));
    await tester.pumpAndSettle();
    expect(find.text('Повторить отключение'), findsNothing);
    await tester.tap(find.text('Проверить состояние'));
    await tester.pumpAndSettle();
    await _kick(tester, 'Повторить отключение');
    state.user = const SessionUser(accountId: 'other', role: 'MEMBER');
    state.notifyListeners();
    api.kicks.last.complete(1);
    await tester.pumpAndSettle();
    expect(find.text('@peer'), findsNothing);
    expect(find.textContaining('отозвано'), findsNothing);
    expect(find.text('Отключить от голоса'), findsNothing);
  });

  testWidgets(
    'failed logout retires old card and permits a fresh profile read',
    (tester) async {
      await _card(tester, state);
      await _kick(tester);
      final ticket = state.session.scope.close();
      state.notifyListeners();
      state.session.scope.resume(ticket);
      state.notifyListeners();
      api.kicks.single.complete(1);
      await tester.pumpAndSettle();
      expect(find.text('@peer'), findsNothing);
      expect(find.textContaining('отозвано'), findsNothing);
      await tester.tap(find.text('Повторить'));
      await tester.pumpAndSettle();
      expect(find.text('@peer'), findsOneWidget);
      expect(api.reads, 2);
      expect(api.kicks, hasLength(1));
    },
  );

  testWidgets('late action cannot affect replacement card', (tester) async {
    await _card(tester, state);
    await _kick(tester);
    await _card(tester, state, 'different');
    api.kicks.single.complete(1);
    await tester.pumpAndSettle();
    expect(find.text('different'), findsOneWidget);
    expect(find.textContaining('отозвано'), findsNothing);
  });
}
