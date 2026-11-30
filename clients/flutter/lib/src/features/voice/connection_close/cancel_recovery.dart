import '../lifecycle/controller.dart';
import 'cancel_intent.dart';

extension VoiceRecoveryCancellation on VoiceController {
  void cancelVoiceRecovery({
    bool retainReleasedLeases = false,
    String reason = 'other',
  }) {
    final intent = voiceRecoveryIntentId,
        channel = voiceRecoveryIntentChannelId;
    voiceRecoveryIntentId = null;
    voiceRecoveryIntentChannelId = null;
    if (intent != null && channel != null)
      cancelPendingVoiceIntent(this, intent, channel);
    voiceRecoveryTelemetry.finish('cancel', reason);
    voiceRecoveryGeneration++;
    voiceRecoveryTimer?.cancel();
    voiceRecoveryTimer = null;
    voiceRecoveryActive = false;
    voiceRecoveryUnreleasedLease = null;
    if (!retainReleasedLeases) voiceRecoveryReleasedLeases.clear();
  }

  void terminateVoiceRecovery(String message, String reason) {
    voiceRecoveryTelemetry.finish('terminal', reason);
    cancelVoiceRecovery();
    voiceChannel = null;
    voicePhase = VoicePhase.error;
    error = message;
    notifyListeners();
  }
}
