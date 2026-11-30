import '../../../core/http/api_failure.dart';
import '../lifecycle/controller.dart';

enum RecoveryRelease { released, retry, access, conflict }

Future<RecoveryRelease> releaseForRecovery(
  VoiceController voice,
  String lease,
) async {
  try {
    await voice.api.releaseVoice(lease).timeout(const Duration(seconds: 5));
    return RecoveryRelease.released;
  } catch (cause) {
    if (cause is ApiFailure) {
      if (cause.status == 404) return RecoveryRelease.released;
      if (cause.status == 401 || cause.status == 403) {
        return RecoveryRelease.access;
      }
      if (cause.status == 409) return RecoveryRelease.conflict;
    }
    return RecoveryRelease.retry;
  }
}
