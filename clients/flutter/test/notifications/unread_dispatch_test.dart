import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/realtime/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/native_notifications.dart';
import 'package:flutter_test/flutter_test.dart';

import '../notification_scope/fakes.dart';

const dialog = DirectConversation(
  id: 'dialog',
  participantId: 'other',
  displayName: 'Other',
  unreadCount: 0,
);
const channel = GuildChannel(
  id: 'channel',
  name: 'Chat',
  kind: ChannelKind.text,
  admissionClosed: false,
);
ChannelTopology topologyWith(int unread) => ChannelTopology(
  revision: 1,
  categories: [
    ChannelCategory(
      id: 'category',
      name: 'QA',
      channels: [channel.withUnreadCounts(unread: unread, mentions: 0)],
    ),
  ],
);

class MessageApi extends ApiClient {
  int reads = 0;
  @override
  Future<ChannelTopology> topology() async {
    reads++;
    return topologyWith(1);
  }

  @override
  Future<List<DirectConversation>> directMessages() async {
    reads++;
    return [dialog.withUnreadCount(1)];
  }

  @override
  Future<ChatMessagePage> messagePage(
    String channelId, {
    String? before,
    String? at,
  }) async => const ChatMessagePage(messages: []);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final direct in [false, true]) {
    final kind = direct ? 'direct_message.message_created' : 'message.created';
    for (final previous in [0, 1, null]) {
      test('$kind compares with pre-refresh unread $previous', () async {
        final api = MessageApi();
        final driver = NotificationDriverFake();
        final alerts = NativeNotificationService(
          driver: driver,
          preferences: NotificationPreferencesFake(),
          supportedOnCurrentPlatform: true,
        );
        final state = AppState(api, nativeNotifications: alerts);
        addTearDown(state.dispose);
        state.session.scope.begin();
        state.session.user = const SessionUser(
          accountId: 'member',
          role: 'MEMBER',
        );
        state.session.phase = AppPhase.ready;
        await alerts.useAccount('member');
        expect(await alerts.enable(), isTrue);
        alerts.appIsForeground = false;
        if (previous != null) {
          state.workspace.topology = topologyWith(previous);
          state.workspace.directMessages = [dialog.withUnreadCount(previous)];
        }
        state.workspace.selectedChannel = channel;
        state.realtime.socketAttempt.begin();
        await state.realtime.dispatch(
          RealtimeEvent('event', kind, {
            if (direct)
              'direct_message_id': dialog.id
            else
              'channel_id': channel.id,
            'message_id': 'message',
          }),
        );
        await Future<void>.delayed(Duration.zero);
        final increased = previous == 0 || (direct && previous == null);
        expect(driver.shown, increased ? 1 : 0);
        expect(api.reads, 1);
      });
    }
  }
}
