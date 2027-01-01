part of 'controller.dart';

extension RemoteNotificationEvents on RemoteNotificationController {
  void packet(Map<String, dynamic> data, {bool tap = false}) {
    if (disposed || inbox.accept(data)) return;
    final envelope = NotificationEnvelope.fromProvider(
      data,
      DateTime.now().toUtc(),
    );
    if (envelope == null) return;
    if (tap) {
      if (handledTaps.contains(envelope.notificationRef) ||
          _openingTap?.notificationRef == envelope.notificationRef) {
        return;
      }
      pendingTap = envelope;
      unawaited(openPending());
    } else if (foreground &&
        binding?['id'] == envelope.bindingRef &&
        binding?['generation'] == envelope.generation) {
      unawaited(foregroundNotice(envelope));
    }
  }

  Future<void> presented(String ref, int generation) async {
    try {
      await api?.checked('POST', '/notification-references/presented', {
        'ref': ref,
        'generation': generation,
      });
    } catch (_) {}
  }

  Future<void> foregroundNotice(NotificationEnvelope envelope) async {
    final version = epoch, key = scope;
    if (key == null) return;
    try {
      if (await NotificationDedup(local.preferences).claim(
        key,
        envelope.notificationRef,
        envelope.generation,
        envelope.expiresAt,
        () => current(version),
      )) {
        hint = envelope.title;
        changed();
      }
    } catch (_) {
      /* Never introduce another system presenter when storage fails. */
    }
    if (current(version)) {
      await presented(envelope.notificationRef, envelope.generation);
    }
  }

  Future<void> realtime(String? kind, Map<String, dynamic> data) async {
    if (kind == 'notification.preferences_changed') {
      await preferences?.load();
      return;
    }
    if (kind != 'notification.queued' ||
        !foreground ||
        !activeDevice ||
        data['version'] != 1 ||
        binding?['id'] != data['binding_ref'] ||
        binding?['generation'] != data['generation']) {
      return;
    }
    final visible = visibleConversation?.call();
    if (visible?['conversation_id'] != data['conversation_id']) {
      hint = data['kind'] == 'DM'
          ? 'Новое личное сообщение'
          : 'Новая активность в канале';
      changed();
    }
    await presented(data['ref'] as String, data['generation'] as int);
  }
}
