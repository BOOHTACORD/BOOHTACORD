part of '../controller.dart';

extension VoiceRecoveryCancellation on VoiceController {
  void cancelVoiceRecovery({
    bool retainReleasedLeases = false,
    String reason = 'other',
  }) {
    final intent = voiceRecoveryIntentId,
        channel = voiceRecoveryIntentChannelId;
    _voiceRecoveryIntentId = null;
    _voiceRecoveryIntentChannelId = null;
    if (intent != null && channel != null) {
      cancelPendingVoiceIntent(this, intent, channel);
    }
    voiceRecoveryTelemetry.finish('cancel', reason);
    _voiceRecoveryGeneration++;
    _voiceRecoveryTimer?.cancel();
    _voiceRecoveryTimer = null;
    if (_voiceRecoveryActive && room == null) {
      microphoneMuted = false;
      deafened = false;
      mutedBeforeDeafen = false;
    }
    _voiceRecoveryActive = false;
    _voiceRecoveryUnreleasedLease = null;
    if (!retainReleasedLeases) _voiceRecoveryReleasedLeases.clear();
  }

  void terminateVoiceRecovery(String message, String reason) {
    voiceRecoveryTelemetry.finish('terminal', reason);
    cancelVoiceRecovery();
    _voiceChannel = null;
    _voicePhase = VoicePhase.error;
    error = message;
    notifyListeners();
  }
}
