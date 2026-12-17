part of '../controller.dart';

extension VoiceRecoveryCompletion on VoiceController {
  void completeVoiceRecovery() {
    _voiceRecoveryIntentId = null;
    _voiceRecoveryIntentChannelId = null;
    voiceRecoveryTelemetry.finish('success', 'none');
    cancelVoiceRecovery();
    error = null;
    notifyListeners();
  }
}
