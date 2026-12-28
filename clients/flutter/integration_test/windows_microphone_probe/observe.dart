import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:livekit_client/livekit_client.dart' as lk;
import 'package:boohtacord_desktop/src/app_state.dart';

import 'continuity.dart';

const _bridge = MethodChannel('livekit_client');

Future<List<Map<String, num>>> observeGain(
  AppState app,
  lk.Room room,
  String engine,
  double percent,
  ProbeContinuity series,
) async {
  if (!Platform.isWindows || !kDebugMode || app.room != room) {
    throw StateError('Expected the original Windows QA room');
  }
  await app.updateMicrophoneSettings(microphoneGainPercent: percent);
  await Future<void>.delayed(const Duration(seconds: 1));
  Map<String, String> checkRoom() {
    if (!identical(app.room, room) ||
        app.audioProcessing.autoGainControl ||
        app.microphoneSettings.microphoneGainPercent != percent ||
        app.microphoneControlsRuntime.status != 'active' ||
        app.noiseSuppressionRuntime.effectiveMode != engine) {
      throw StateError('Expected original QA room, processor and manual gain');
    }
    return series.sources(room);
  }

  final ids = checkRoom();
  final before = app.noiseSuppressionRuntime;
  final generation = await _bridge.invokeMethod<int>('qaBeginMicProbe', ids);
  if (generation == null) throw StateError('No native probe');
  final args = {'generation': generation};
  Future<void> switchGate(String command) async {
    if (await _bridge.invokeMethod<bool>(command, args) != true) {
      throw StateError('Native measurement gate did not acknowledge command');
    }
  }

  late final List<dynamic>? result;
  try {
    await Future<void>.delayed(const Duration(milliseconds: 300));
    checkRoom();
    await switchGate('qaOpenMicProbe');
    for (var i = 0; i < 20; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 100));
      checkRoom();
      // Opening the same generation rechecks native identity and cannot reopen
      // a closed window, even if a replacement track reuses the Dart ID.
      await switchGate('qaOpenMicProbe');
    }
    await switchGate('qaCloseMicProbe');
    await Future<void>.delayed(const Duration(milliseconds: 300));
  } finally {
    result = await _bridge.invokeListMethod<dynamic>('qaFinishMicProbe', args);
  }
  checkRoom();
  final after = app.noiseSuppressionRuntime;
  if (after.processedFrames <= before.processedFrames ||
      after.fallbackFrames != before.fallbackFrames ||
      result?.length != 3) {
    throw StateError('Incomplete processing or fallback during measurement');
  }
  final rows = result!.map((e) => Map<String, num>.from(e as Map)).toList();
  if (rows.any(
    (row) =>
        row['before']! < 5 ||
        row['after']! < 5 ||
        row['invalid'] != 0 ||
        row['excess'] != 0 ||
        row['blocks']! < 100 ||
        !row['rms']!.isFinite,
  )) {
    throw StateError('Insufficient valid 10 ms microphone callbacks');
  }
  return rows;
}
