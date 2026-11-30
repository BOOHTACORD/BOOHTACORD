import '../lifecycle/controller.dart';

extension VoiceAdmissionIntentSettlement on VoiceController {
  void settleRecoveryIntent(String? intent) {
    if (intent != null && voiceRecoveryIntentId == intent) {
      voiceRecoveryIntentId = null;
      voiceRecoveryIntentChannelId = null;
    }
  }
}
