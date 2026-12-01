part of '../controller.dart';

extension VoiceRecoveryCompletion on VoiceController {
  Future<void> completeVoiceRecovery(bool restoreDeafen) async {
    _voiceRecoveryIntentId = null;
    _voiceRecoveryIntentChannelId = null;
    voiceRecoveryTelemetry.finish('success', 'none');
    cancelVoiceRecovery();
    if (restoreDeafen && !deafened) await toggleDeafen();
    error = null;
    notifyListeners();
  }
}
