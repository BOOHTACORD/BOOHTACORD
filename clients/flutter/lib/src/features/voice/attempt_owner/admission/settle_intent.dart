part of '../controller.dart';

extension VoiceAdmissionIntentSettlement on VoiceController {
  void settleRecoveryIntent(String? intent) {
    if (intent != null && voiceRecoveryIntentId == intent) {
      _voiceRecoveryIntentId = null;
      _voiceRecoveryIntentChannelId = null;
    }
  }
}
