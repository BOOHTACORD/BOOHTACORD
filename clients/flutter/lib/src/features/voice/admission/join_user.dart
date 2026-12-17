import '../../../models.dart';
import '../lifecycle/controller.dart';
import 'observe.dart';

extension VoiceAdmissionUserJoin on VoiceController {
  Future<void> joinVoice(
    GuildChannel channel, {
    bool listenerOnly = false,
    VoiceJoinTrigger? trigger,
  }) async {
    final recovering = voiceRecoveryActive;
    cancelVoiceRecovery(reason: 'user');
    if (recovering && voiceAdmissionPending) await leaveVoice();
    await observeVoiceAdmission(
      this,
      channel,
      listenerOnly,
      () => admitVoice(channel, listenerOnly: listenerOnly),
      trigger: trigger,
    );
  }
}
