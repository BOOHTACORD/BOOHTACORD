part of 'controller.dart';

class NotificationTapDeferred implements Exception {
  const NotificationTapDeferred();
}

extension NotificationTap on RemoteNotificationController {
  void clearTap() {
    pendingTap = null;
    _openingTap = null;
    tapError = null;
    retryTap = false;
  }

  bool tapValid(NotificationEnvelope tap) =>
      identical(pendingTap, tap) &&
      tap.expiresAt.isAfter(DateTime.now().toUtc()) &&
      binding?['id'] == tap.bindingRef &&
      binding?['generation'] == tap.generation;

  Future<void> openPending() async {
    final tap = pendingTap, port = api, version = epoch;
    if (tap == null ||
        port == null ||
        capability == null ||
        !current(version) ||
        identical(tap, _openingTap)) {
      return;
    }
    if (handledTaps.contains(tap.notificationRef)) {
      clearTap();
      return;
    }
    bool owns() => current(version) && identical(pendingTap, tap);
    void reject() {
      clearTap();
      tapError =
          'Уведомление относится к другому профилю или больше недоступно.';
    }

    bool ready() {
      if (!owns()) return false;
      if (!tapValid(tap)) {
        reject();
        return false;
      }
      if (canNavigate?.call() == false) {
        tapError = 'Завершите изменения в настройках и вернитесь к беседе, чтобы открыть уведомление.';
        return false;
      }
      return true;
    }

    _openingTap = tap;
    retryTap = false;
    tapError = null;
    changed();
    try {
      if (!ready()) return;
      final target = await port.checked(
        'POST',
        '/notification-references/resolve',
        {'ref': tap.notificationRef, 'generation': tap.generation},
      );
      if (!ready()) return;
      await navigate?.call(target);
      // A successful navigation opens the context panel itself.
      if (!owns()) return;
      handledTaps.add(tap.notificationRef);
      if (handledTaps.length > 512) handledTaps.remove(handledTaps.first);
      clearTap();
    } on NotificationTapDeferred {
      ready();
    } catch (failure) {
      if (!owns()) return;
      if (tapValid(tap) && _temporary(failure)) {
        retryTap = true;
        tapError = 'Не удалось открыть уведомление. Проверьте соединение.';
      } else {
        reject();
      }
    } finally {
      if (identical(_openingTap, tap)) _openingTap = null;
      if (current(version)) changed();
    }
  }
}

bool _temporary(Object cause) {
  if (cause is TimeoutException ||
      cause is IOException ||
      cause is ClientException) {
    return true;
  }
  final status = switch (cause) {
    NotificationPreferenceError() => cause.status,
    ApiFailure() => cause.status,
    _ => null,
  };
  return status == 408 || status == 429 || (status != null && status >= 500);
}
