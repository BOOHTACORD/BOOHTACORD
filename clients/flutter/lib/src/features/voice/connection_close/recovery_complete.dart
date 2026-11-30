import '../lifecycle/controller.dart';

extension VoiceRecoveryCompletion on VoiceController {
  Future<void> completeVoiceRecovery(bool restoreDeafen) async {
    voiceRecoveryIntentId = null;
    voiceRecoveryIntentChannelId = null;
    voiceRecoveryTelemetry.finish('success', 'none');
    cancelVoiceRecovery();
    if (restoreDeafen && !deafened) await toggleDeafen();
    error = null;
    notifyListeners();
  }
}
