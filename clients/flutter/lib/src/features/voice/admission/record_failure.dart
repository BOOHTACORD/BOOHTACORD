import '../../../core/session/scope.dart';
import '../leases/credential_failure.dart';
import '../lifecycle/controller.dart';
import 'failure.dart';

extension VoiceAdmissionFailureRecording on VoiceController {
  Future<void> recordVoiceAdmissionFailure(
    Object failure,
    String? lease,
    SessionTicket ticket,
    int revision,
    int disconnectGeneration,
  ) async {
    final cause = failure is VoiceCredentialFailure ? failure.cause : failure;
    lastVoiceAdmissionFailure = cause;
    if (active(ticket, revision)) {
      await failVoiceAdmission(
        cause,
        lease,
        presentCause: disconnect.generation == disconnectGeneration,
      );
    }
  }
}
