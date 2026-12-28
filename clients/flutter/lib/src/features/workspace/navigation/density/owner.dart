import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../voice/volume_preferences/model.dart';

enum NavigationDensity {
  compact(32, 4, 4),
  regular(40, 8, 8);

  const NavigationDensity(this.minimum, this.padding, this.gap);

  final double minimum;
  final double padding;
  final double gap;
}

class NavigationDensityOwner extends ChangeNotifier {
  NavigationDensityOwner({Future<SharedPreferences> Function()? storage})
    : _storage = storage ?? SharedPreferences.getInstance;

  final Future<SharedPreferences> Function() _storage;
  String? _key;
  int _revision = 0;
  bool _disposed = false;
  Future<void> _writes = Future.value();
  NavigationDensity value = NavigationDensity.regular;
  bool memoryOnly = false;

  Future<void> bind(String? accountId, String baseUrl) async {
    final origin = deploymentOrigin(baseUrl);
    final key = accountId == null || accountId.isEmpty || origin.isEmpty
        ? null
        : 'navigation-density:v1:${Uri.encodeComponent(origin)}:${Uri.encodeComponent(accountId)}';
    if (_key == key || _disposed) return;
    clear();
    _key = key;
    if (key == null) return;
    final revision = _revision;
    try {
      await _writes;
      final stored = (await _storage()).get(key);
      if (revision != _revision) return;
      value = stored == NavigationDensity.compact.name
          ? NavigationDensity.compact
          : NavigationDensity.regular;
    } catch (_) {
      if (revision != _revision) return;
      memoryOnly = true;
    }
    notifyListeners();
  }

  Future<void> choose(NavigationDensity next) {
    if (_disposed) return Future.value();
    final revision = ++_revision;
    final key = _key;
    value = next;
    memoryOnly = key == null;
    if (key == null) {
      notifyListeners();
      return Future.value();
    }
    // Queue in selection order before a listener can start another session.
    // The captured account key owns the write. Only feedback is session-bound.
    final save = _writes = _writes.then((_) async {
      bool saved;
      try {
        final store = await _storage();
        saved = await store.setString(key, next.name);
      } catch (_) {
        saved = false;
      }
      if (revision == _revision && !saved) {
        memoryOnly = true;
        notifyListeners();
      }
    });
    notifyListeners();
    return save;
  }

  void clear() {
    _revision++;
    _key = null;
    value = NavigationDensity.regular;
    memoryOnly = false;
  }

  @override
  void dispose() {
    _disposed = true;
    clear();
    super.dispose();
  }
}
