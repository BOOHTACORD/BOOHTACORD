import 'dart:async';

import '../lifecycle/controller.dart';
import 'recovery.dart';

extension ConversationOutbox on ConversationController {
  Future<bool> scheduleDelivery<T extends Object>({
    required String destination,
    required String id,
    required String owner,
    required Map<String, T> pending,
    required T Function(MessageSendStatus) snapshot,
    required bool Function() available,
    required bool Function() visible,
    required void Function() refresh,
    required Future<T> Function(bool Function()) deliver,
    required void Function(T) confirm,
    required bool Function(T) sameDestination,
  }) {
    final session = admission();
    final origin = api.transport.session.baseUrl;
    sendOrigins[id] = origin;
    bool current() =>
        session() &&
        user?.accountId == owner &&
        api.transport.session.baseUrl == origin;
    bool active() =>
        current() && isReady() && available() && pending.containsKey(id);
    final previous = deliveryTails[destination];
    final done = Completer<void>();
    deliveryTails[destination] = done.future;
    pending[id] = snapshot(MessageSendStatus.queued);
    sending = true;
    error = null;
    if (visible()) refresh();

    final receipt = Completer<T?>();
    void release() => receipt.complete(null);
    Future<bool> run() async {
      try {
        if (previous != null) {
          changed();
          await previous;
        }
        if (!current()) return false;
        if (!pending.containsKey(id)) return true;
        if (!active() || blockedSendRetries.contains(id)) {
          throw const ApiFailure('Беседа недоступна.', status: 403);
        }
        final action = sendObservation.begin(id);
        // History may already confirm the operation before HTTP resolves.
        // Release FIFO immediately. Recovery still checks pending membership.
        releaseDeliveries[id] = release;
        final result = await Future.any<T?>([
          action.run(() => deliver(active)),
          receipt.future,
        ]);
        if (!current()) return false;
        if (!pending.containsKey(id)) return true;
        if (result == null || !active()) {
          throw const ApiFailure('Беседа недоступна.', status: 403);
        }
        sendObservation.accepted(id, result);
        forgetSend(id);
        if (visible()) confirm(result);
        return true;
      } catch (cause) {
        if (!current()) return false;
        // A realtime/history receipt wins even if HTTP later times out.
        if (!pending.containsKey(id)) return true;
        sendObservation.failed(id, cause);
        // A temporary rate limit (including a throttled receipt lookup)
        // allows a manual lookup-first retry with the same client ID.
        final throttled = cause is ApiFailure && cause.status == 429;
        if (!throttled && !uncertainDelivery(cause)) blockedSendRetries.add(id);
        if (!available() ||
            cause is ApiFailure &&
                const [401, 403, 404].contains(cause.status)) {
          blockedSendRetries.addAll(
            pending.entries
                .where((e) => sameDestination(e.value))
                .map((e) => e.key),
          );
        }
        pending[id] = snapshot(MessageSendStatus.failed);
        if (visible()) {
          refresh();
          error = formatError(cause);
        }
        return false;
      } finally {
        if (releaseDeliveries[id] == release) releaseDeliveries.remove(id);
        if (deliveryTails[destination] == done.future) {
          deliveryTails.remove(destination);
          sending = deliveryTails.isNotEmpty;
        }
        done.complete();
        if (current()) changed();
      }
    }

    return run();
  }
}
