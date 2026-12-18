import 'dart:async';

import '../lifecycle/controller.dart';
import 'policy.dart';
import 'session.dart';
import '../../telemetry/action_scope/action.dart';
import '../../../services/client_telemetry.dart';

extension VoiceBackgroundPlayback on VoiceController {
  Future<bool> syncVoicePlaybackForeground() async {
    final targetRoom = room;
    final request = voicePlaybackForeground.beginSynchronization();
    bool current() =>
        !disposed &&
        identical(room, targetRoom) &&
        voicePlaybackForeground.isSynchronizationCurrent(request);
    final keep = shouldKeepVoicePlaybackForeground(
      isAndroid: voicePlaybackForeground.isAndroid,
      voiceActive: room != null && voicePhase != VoicePhase.leaving,
      deafened: deafened,
    );
    if (!keep) {
      await voicePlaybackForeground.stop();
      if (!current()) return false;
      if (voicePlaybackBackgroundUnavailable) {
        voicePlaybackBackgroundUnavailable = false;
        notifyListeners();
      }
      return true;
    }
    if (voicePlaybackForeground.active) {
      if (voicePlaybackBackgroundUnavailable) {
        voicePlaybackBackgroundUnavailable = false;
        notifyListeners();
      }
      return true;
    }
    final flow = ActionScope(
      'voice.background',
      api.transport.session.telemetry,
      enabled: ClientTelemetry.enabled,
    );
    flow.step('authorize');
    try {
      final admission = await voicePlaybackForeground.canStartResult();
      if (!current()) return false;
      if (admission != VoicePlaybackResult.ready) {
        voicePlaybackBackgroundUnavailable = true;
        notifyListeners();
        _finishPlaybackResult(flow, admission);
        return false;
      }
      flow.step('request');
      final promotion = await voicePlaybackForeground.startResult();
      if (!current()) return false;
      final started = promotion == VoicePlaybackResult.ready;
      final stillNeeded = shouldKeepVoicePlaybackForeground(
        isAndroid: voicePlaybackForeground.isAndroid,
        voiceActive: room != null && voicePhase != VoicePhase.leaving,
        deafened: deafened,
      );
      if (!stillNeeded) {
        await voicePlaybackForeground.stop();
        return false;
      }
      voicePlaybackBackgroundUnavailable = !started;
      notifyListeners();
      if (started) flow.step('ready');
      _finishPlaybackResult(flow, promotion);
      return started;
    } finally {
      if (!flow.complete) {
        flow.finish('cancelled', reason: 'generation_changed');
      }
    }
  }

  void backgroundPlaybackStopped() {
    if (disposed ||
        room == null ||
        deafened ||
        voicePhase == VoicePhase.leaving) {
      return;
    }
    if (!voicePlaybackBackgroundUnavailable) {
      final flow = ActionScope(
        'voice.background',
        api.transport.session.telemetry,
        enabled: ClientTelemetry.enabled,
      );
      flow.step('stop');
      flow.finish('failed', reason: 'dependency');
    }
    voicePlaybackForeground.active = false;
    voicePlaybackBackgroundUnavailable = true;
    notifyListeners();
  }

  void stopVoicePlaybackForeground() {
    unawaited(voicePlaybackForeground.stop());
  }
}

void _finishPlaybackResult(ActionScope flow, VoicePlaybackResult result) {
  final (outcome, reason) = switch (result) {
    VoicePlaybackResult.ready => ('success', 'none'),
    VoicePlaybackResult.rejected => ('rejected', 'conflict'),
    VoicePlaybackResult.timedOut => ('timeout', 'deadline'),
    VoicePlaybackResult.failed => ('failed', 'dependency'),
    VoicePlaybackResult.cancelled => ('cancelled', 'generation_changed'),
  };
  flow.finish(outcome, reason: reason);
}
