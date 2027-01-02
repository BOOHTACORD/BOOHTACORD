import 'dart:async';

import '../../../core/session/scope.dart';
import '../../realtime/lifecycle/event.dart';
import '../../workspace/lifecycle/controller.dart';
import '../lifecycle/controller.dart';
import 'unread.dart';

class MessageNotificationDispatch {
  MessageNotificationDispatch(
    this.scope,
    this.workspace,
    this.notifications, {
    required this.hasUser,
    this.isWelcome,
  });
  final SessionScope scope;
  final WorkspaceController workspace;
  final NotificationController notifications;
  final bool Function() hasUser;
  final Future<bool> Function(RealtimeEvent)? isWelcome;
  void call(RealtimeEvent event, int? previousUnread) {
    unawaited(deliver(event, previousUnread));
  }

  Future<void> deliver(RealtimeEvent event, int? previousUnread) async {
    final ticket = scope.capture();
    if (!ticket.isActive || !hasUser() || event.kind == null) return;
    try {
      var body = notificationBodyForUnreadIncrease(
        kind: event.kind!,
        previousUnread: previousUnread,
        currentUnread: addressedUnreadCount(
          workspace,
          event.kind,
          event.payload,
        ),
      );
      if (body == null) return;
      if (event.kind == 'message.created' &&
          notifications.enabled &&
          !notifications.appIsForeground &&
          isWelcome != null &&
          await isWelcome!(event)) {
        body = 'Новый участник в гильдии.';
      }
      if (!ticket.isActive) return;
      await notifications.deliver(
        eventId: event.id,
        body: body,
        appIsForeground: notifications.appIsForeground,
      );
    } catch (_) {
      // Native alerts must not interfere with message or realtime recovery.
    }
  }
}
