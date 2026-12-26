import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

class SourceInventory extends ChangeNotifier {
  SourceInventory({required this.enabled, this.capturer});
  final rtc.DesktopCapturer? capturer;
  final bool enabled;
  final sources = <String, rtc.DesktopCapturerSource>{};
  final subscriptions = <StreamSubscription<rtc.DesktopCapturerSource>>[];
  rtc.SourceType type = rtc.SourceType.Screen;
  String? selectedId;
  bool selectionLost = false;
  final _removedDuringLoad = <String>{};
  void _loseSelection() {
    selectionLost = selectedId != null || selectionLost;
    selectedId = null;
  }

  String? error;
  bool loading = true;
  bool disposed = false;
  int generation = 0;
  Timer? refreshTimer;
  rtc.DesktopCapturerSource? get selected => sources[selectedId];
  void start() {
    if (!enabled) {
      loading = false;
      return;
    }
    final capturer = this.capturer ?? rtc.desktopCapturer;
    subscriptions.add(
      capturer.onAdded.stream.listen((source) {
        if (disposed || source.type != type) return;
        _removedDuringLoad.remove(source.id);
        sources[source.id] = source;
        notifyListeners();
      }),
    );
    for (final stream in [
      capturer.onThumbnailChanged.stream,
      capturer.onNameChanged.stream,
    ]) {
      subscriptions.add(
        stream.listen((source) {
          if (disposed ||
              source.type != type ||
              !sources.containsKey(source.id)) {
            return;
          }
          sources[source.id] = source;
          notifyListeners();
        }),
      );
    }
    subscriptions.add(
      capturer.onRemoved.stream.listen((source) {
        if (disposed || source.type != type) return;
        if (loading) _removedDuringLoad.add(source.id);
        sources.remove(source.id);
        if (selectedId == source.id) _loseSelection();
        notifyListeners();
      }),
    );
    unawaited(load());
    refreshTimer = Timer.periodic(
      const Duration(seconds: 4),
      (_) => unawaited(update()),
    );
  }

  Future<void> load() async {
    if (disposed || !enabled) return;
    final expected = ++generation;
    final requested = type;
    _removedDuringLoad.clear();
    loading = true;
    error = null;
    notifyListeners();
    try {
      final result = await (capturer ?? rtc.desktopCapturer).getSources(
        types: [requested],
        thumbnailSize: rtc.ThumbnailSize(640, 360),
      );
      if (disposed || expected != generation) return;
      sources
        ..clear()
        ..addEntries(
          result
              .where(
                (s) =>
                    s.type == requested && !_removedDuringLoad.contains(s.id),
              )
              .map((source) => MapEntry(source.id, source)),
        );
      if (!sources.containsKey(selectedId)) _loseSelection();
      loading = false;
      notifyListeners();
    } catch (_) {
      if (disposed || expected != generation) return;
      loading = false;
      error = 'Не удалось получить список источников.';
      notifyListeners();
    }
  }

  Future<void> update() async {
    if (disposed || !enabled) return;
    try {
      await (capturer ?? rtc.desktopCapturer).updateSources(types: [type]);
    } catch (_) {}
  }

  void selectType(rtc.SourceType value) {
    if (type == value) return;
    type = value;
    selectionLost = false;
    selectedId = null;
    sources.clear();
    unawaited(load());
  }

  void select(String id) {
    if (!sources.containsKey(id)) return;
    selectionLost = false;
    selectedId = id;
    notifyListeners();
  }

  @override
  void dispose() {
    disposed = true;
    generation++;
    refreshTimer?.cancel();
    for (final subscription in subscriptions) {
      unawaited(subscription.cancel());
    }
    super.dispose();
  }
}
