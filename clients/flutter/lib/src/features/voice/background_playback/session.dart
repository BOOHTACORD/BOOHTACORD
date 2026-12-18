import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';

enum VoicePlaybackResult { ready, rejected, timedOut, failed, cancelled }

class VoicePlaybackForegroundSession {
  VoicePlaybackForegroundSession({
    bool? android,
    Future<bool> Function(String)? invoke,
  }) : _android = android ?? Platform.isAndroid,
       _invoke =
           invoke ??
           ((method) async =>
               await channel.invokeMethod<bool>(method) ??
               (throw StateError('Missing playback response'))) {
    if (_android && invoke == null) {
      channel.setMethodCallHandler((call) async {
        if (call.method == 'stopped' && !_disposed) {
          _generation++;
          _synchronization++;
          _starting = null;
          active = false;
          onStopped?.call();
        }
      });
      _ownsHandler = true;
    }
  }

  static const channel = MethodChannel('boohtacord/voice_playback');
  final bool _android;
  bool get isAndroid => _android;
  final Future<bool> Function(String) _invoke;
  bool active = false;
  bool _disposed = false;
  bool _ownsHandler = false;
  int _generation = 0;
  int _synchronization = 0;
  Future<VoicePlaybackResult>? _starting;
  void Function()? onStopped;
  int beginSynchronization() => ++_synchronization;
  bool isSynchronizationCurrent(int request) =>
      !_disposed && request == _synchronization;

  Future<bool> canStart() async =>
      await canStartResult() == VoicePlaybackResult.ready;

  Future<VoicePlaybackResult> canStartResult() async {
    if (_disposed) return VoicePlaybackResult.cancelled;
    if (!_android) return VoicePlaybackResult.ready;
    try {
      final permitted = await _invoke('canStart')
          .timeout(const Duration(seconds: 2));
      return permitted
          ? VoicePlaybackResult.ready
          : VoicePlaybackResult.rejected;
    } on TimeoutException {
      return VoicePlaybackResult.timedOut;
    } catch (_) {
      return VoicePlaybackResult.failed;
    }
  }

  Future<bool> start() async =>
      await startResult() == VoicePlaybackResult.ready;

  Future<VoicePlaybackResult> startResult() {
    if (_disposed) return Future.value(VoicePlaybackResult.cancelled);
    if (!_android) return Future.value(VoicePlaybackResult.ready);
    return _starting ??= _start(_generation);
  }

  Future<VoicePlaybackResult> _start(int generation) async {
    try {
      final result = await _requestStart();
      if (_disposed || generation != _generation) {
        return VoicePlaybackResult.cancelled;
      }
      active = result == VoicePlaybackResult.ready;
      if (!active) await stop();
      return result;
    } finally {
      if (generation == _generation) _starting = null;
    }
  }

  Future<VoicePlaybackResult> _requestStart() async {
    try {
      final ready = await _invoke('start').timeout(const Duration(seconds: 5));
      return ready ? VoicePlaybackResult.ready : VoicePlaybackResult.failed;
    } on TimeoutException {
      return VoicePlaybackResult.timedOut;
    } on PlatformException catch (error) {
      return switch (error.code) {
        'PLAYBACK_START_REJECTED' => VoicePlaybackResult.rejected,
        'PLAYBACK_START_TIMEOUT' => VoicePlaybackResult.timedOut,
        'PLAYBACK_START_CANCELLED' => VoicePlaybackResult.cancelled,
        _ => VoicePlaybackResult.failed,
      };
    } catch (_) {
      return VoicePlaybackResult.failed;
    }
  }

  Future<void> stop() async {
    _generation++;
    _starting = null;
    active = false;
    if (_android) {
      try {
        await _invoke('stop').timeout(const Duration(seconds: 2));
      } catch (_) {}
    }
  }

  Future<void> dispose() async {
    _disposed = true;
    onStopped = null;
    await stop();
    if (_ownsHandler) {
      channel.setMethodCallHandler(null);
      _ownsHandler = false;
    }
  }
}
