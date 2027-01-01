part of 'firebase_driver.dart';

extension FirebaseInitialization on FirebasePushDriver {
  Future<void> initializeForPush() async {
    if (!supported || _disposed) throw const PushUnavailable('unavailable');
    if (_initialized) return;
    return _initializing ??= _install().whenComplete(
      () => _initializing = null,
    );
  }

  Future<void> _install() async {
    void checkActive() {
      if (_disposed) throw const PushUnavailable('cancelled');
    }

    await source.prepare();
    checkActive();
    await source.configure(configuration);
    checkActive();
    source.installBackgroundHandler();
    final pending = <StreamSubscription<dynamic>>[];
    try {
      checkActive();
      pending.add(
        source.messages.listen((m) {
          if (!_disposed) _messages.add(Map.of(m.data));
        }),
      );
      pending.add(
        source.taps.listen((m) {
          if (!_disposed) _taps.add(Map.of(m.data));
        }),
      );
      pending.add(
        source.targets.listen(
          (fid) {
            if (!_disposed) _targets.add(fid);
          },
          onError: (Object _) {
            if (!_disposed) {
              _targets.addError(
                const PushUnavailable('registration_unavailable'),
              );
            }
          },
        ),
      );
      checkActive();
      _subscriptions.addAll(pending);
      _initialized = true;
    } catch (_) {
      await Future.wait([for (final sub in pending) Future.sync(sub.cancel)]);
      rethrow;
    }
  }
}
