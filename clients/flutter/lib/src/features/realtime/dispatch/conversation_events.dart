import 'dart:async';

import '../../conversation/lifecycle/controller.dart';
import '../../notifications/message_events/unread.dart';
import '../../workspace/lifecycle/controller.dart';
import '../lifecycle/event.dart';
import '../../telemetry/realtime/process.dart';
import 'direct_message.dart';
import 'text_message.dart';

Future<bool> dispatchConversationEvent(
  RealtimeEvent event,
  WorkspaceController workspace,
  ConversationController conversation,
  void Function(RealtimeEvent, int? previousUnread) notifyMessage,
  bool Function() current,
) async {
  final payload = event.payload;
  // Read before history and navigation refreshes can replace the old counts.
  final previousUnread = addressedUnreadCount(workspace, event.kind, payload);
  switch (event.kind) {
    case 'message.created':
    case 'message.updated':
    case 'message.deleted':
      if (workspace.selectedChannel?.id == payload['channel_id']) {
        await refreshReceived(
          event,
          conversation.api.transport.session.telemetry,
          () => refreshTextEvent(
            conversation,
            workspace,
            payload['message_id'] as String?,
            current,
          ),
          () => conversation.messages
              .map((message) => (id: message.id, value: message as Object))
              .toList(),
        );
      }
      if (!current()) return true;
      await workspace.refreshTopology(strict: true);
      if (current() && event.kind == 'message.created') {
        notifyMessage(event, previousUnread);
      }
      return true;
    case 'direct_message.message_created':
    case 'direct_message.message_updated':
    case 'direct_message.message_deleted':
      if (conversation.selectedDirectMessage?.id ==
          payload['direct_message_id']) {
        await refreshReceived(
          event,
          conversation.api.transport.session.telemetry,
          () => refreshDirectEvent(
            conversation,
            payload['message_id'] as String?,
            false,
            current,
          ),
          () => conversation.directMessageHistory
              .map((message) => (id: message.id, value: message as Object))
              .toList(),
        );
      }
      if (!current()) return true;
      await workspace.refreshDirectMessages(strict: true);
      if (current() && event.kind == 'direct_message.message_created') {
        // A newly opened conversation may be absent from the previous list.
        notifyMessage(event, previousUnread ?? 0);
      }
      return true;
    default:
      return false;
  }
}
