import '../../../models.dart';
import '../../../core/http/transport.dart';
import '../../telemetry/action_scope/action.dart';
import 'credential_failure.dart';
import 'request_deadline.dart';

class VoiceLeasesApi {
  VoiceLeasesApi(this.transport);
  final ApiTransport transport;

  Future<(String, VoiceCredential)> voiceCredential(
    String channelId, {
    bool transfer = false,
    String? intentId,
    Duration acquisitionTimeout = const Duration(seconds: 5),
    Duration credentialTimeout = const Duration(seconds: 5),
  }) async {
    ActionScope.current?.step('lease');
    final leaseData = await voiceLeaseRequest(
      transport,
      'POST',
      '/voice/channels/$channelId/leases',
      acquisitionTimeout,
      body: {'transfer': transfer},
      extraHeaders: intentId == null
          ? null
          : {'X-Voice-Recovery-Intent': intentId},
    ) as Map<String, dynamic>;
    final leaseId = leaseData['id'] as String;
    try {
      ActionScope.current?.step('credential');
      final credential = await voiceLeaseRequest(
        transport,
        'POST',
        '/voice/leases/$leaseId/credential',
        credentialTimeout,
      ) as Map<String, dynamic>;
      return (
        leaseId,
        VoiceCredential(
          url: credential['url'] as String,
          token: credential['token'] as String,
          microphoneAllowed: credential['microphone_allowed'] as bool? ?? true,
        ),
      );
    } catch (cause) {
      throw VoiceCredentialFailure(leaseId, cause);
    }
  }

  Future<void> cancelRecoveryIntent(String intentId, String channelId) async {
    await voiceLeaseRequest(
      transport,
      'DELETE',
      '/voice/leases/$intentId',
      const Duration(seconds: 5),
      extraHeaders: {'X-Voice-Recovery-Channel': channelId},
      requireRecoveryCancellation: true,
    );
  }

  static final _participantSid = RegExp(r'^PA_[A-Za-z0-9_-]{1,64}$');

  Future<void> releaseVoice(
    String leaseId, {
    String? participantSid,
    Duration timeout = const Duration(seconds: 5),
  }) async {
    await voiceLeaseRequest(
      transport,
      'DELETE',
      '/voice/leases/$leaseId',
      timeout,
      extraHeaders:
          participantSid != null && _participantSid.hasMatch(participantSid)
          ? {'X-Voice-Leave-Participant': participantSid}
          : null,
    );
  }
}
