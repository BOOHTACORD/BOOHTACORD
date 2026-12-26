import 'dart:async';

/// The currently mounted editor owns its draft. Only its decision crosses
/// the navigation boundary, never the contents of the fields.
class PanelExit {
  Object? _owner;
  FutureOr<bool> Function()? _canLeave;
  bool _pending = false;

  void register(Object owner, FutureOr<bool> Function() canLeave) {
    _owner = owner;
    _canLeave = canLeave;
  }

  void unregister(Object owner) {
    if (!identical(owner, _owner)) return;
    _owner = null;
    _canLeave = null;
  }

  Future<void> run(
    FutureOr<void> Function() action, {
    required bool Function() current,
    Future<bool> Function()? confirm,
  }) async {
    if (_pending || !current()) return;
    final owner = _owner;
    bool valid() => identical(owner, _owner) && current();
    _pending = true;
    try {
      final decision = _canLeave?.call() ?? true;
      final allowed = decision is Future<bool> ? await decision : decision;
      if (!allowed || !valid()) return;
      if (confirm != null && (!await confirm() || !valid())) return;
    } finally {
      _pending = false;
    }
    await action();
  }
}
