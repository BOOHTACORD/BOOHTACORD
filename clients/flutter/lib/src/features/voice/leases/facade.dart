import '../../../models.dart';
import '../../../core/http/facade_base.dart';
import 'api.dart';

mixin VoiceLeasesFacade on ApiFacadeBase {
  late final _voiceLeases = VoiceLeasesApi(transport);

  Future<(String, VoiceCredential)> voiceCredential(
    String channelId, {
    bool transfer = false,
    String? intentId,
  }) => transport.run(
    () => _voiceLeases.voiceCredential(
      channelId,
      transfer: transfer,
      intentId: intentId,
    ),
  );

  Future<void> cancelVoiceRecoveryIntent(String id, String channel) =>
      transport.run(
        () => _voiceLeases.cancelRecoveryIntent(id, channel),
        allowClosed: true,
      );

  Future<void> releaseVoiceByUser(String leaseId, String participantSid) =>
      transport.run(
        () => _voiceLeases.releaseVoice(leaseId, participantSid: participantSid),
      );

  Future<void> releaseVoice(String leaseId) => transport.run(
    () => _voiceLeases.releaseVoice(leaseId),
    allowClosed: true,
  );
}
