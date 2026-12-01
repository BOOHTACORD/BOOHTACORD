part of '../controller.dart';

extension VoiceAdmissionFailureRecording on VoiceController {
  Future<void> recordVoiceAdmissionFailure(
    Object failure,
    String? lease,
    SessionTicket ticket,
    int revision,
    int disconnectGeneration,
  ) async {
    final cause = failure is VoiceCredentialFailure ? failure.cause : failure;
    if (active(ticket, revision)) {
      _lastVoiceAdmissionFailure = cause;
      await failVoiceAdmission(
        cause,
        lease,
        presentCause: disconnect.generation == disconnectGeneration,
      );
    }
  }
}
