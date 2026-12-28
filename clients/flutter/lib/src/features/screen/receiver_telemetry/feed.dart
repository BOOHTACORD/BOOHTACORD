import 'sample.dart';

/// Transient subscription for mounted viewers only. No chat queue or replay cursor.
class ScreenTelemetryFeed {
  final _listeners = <void Function(SenderSample?), SenderScope>{};
  final _seen = <SenderScope, (int, DateTime)>{};

  void listen(SenderScope scope, void Function(SenderSample?) listener) =>
      _listeners[listener] = scope;
  void remove(void Function(SenderSample?) listener) =>
      _listeners.remove(listener);

  void receive(Json source) {
    if (_listeners.isEmpty) return;
    final sample = parseSenderSample(source);
    if (sample == null || !_listeners.containsValue(sample.scope)) return;
    final previous = _seen[sample.scope];
    if (previous != null &&
        (sample.sequence <= previous.$1 ||
            !sample.received.isAfter(previous.$2))) {
      return;
    }
    _seen.remove(sample.scope);
    _seen[sample.scope] = (sample.sequence, sample.received);
    if (_seen.length > 32) _seen.remove(_seen.keys.first);
    for (final entry in _listeners.entries.toList()) {
      if (entry.value == sample.scope) entry.key(sample);
    }
  }

  void clear({bool sessionEnded = false}) {
    if (sessionEnded) _seen.clear();
    for (final listener in _listeners.keys.toList()) {
      listener(null);
    }
  }
}
