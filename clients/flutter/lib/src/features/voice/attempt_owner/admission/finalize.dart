part of '../controller.dart';

extension VoiceAdmissionFinalize on VoiceController {
  Future<void> finalizeVoiceAdmission({
    required Room? candidate,
    required EventsListener<RoomEvent>? events,
    required String? lease,
    required bool connected,
    required SessionTicket ticket,
    required int revision,
  }) async {
    if (!connected) {
      // Captured candidate cleanup remains valid after cancellation; global
      // screen state belongs to the current attempt only.
      if (active(ticket, revision)) await screen.stopScreenShare();
      try {
        await candidate?.disconnect();
      } catch (_) {}
      await events?.dispose();
      if (identical(voiceEvents, events)) _voiceEvents = null;
      if (lease != null && ticket.isActive) {
        if (voiceRecoveryActive && active(ticket, revision)) {
          _voiceRecoveryReleasedLeases.add(lease);
          if (_voiceRecoveryReleasedLeases.length > 16) {
            _voiceRecoveryReleasedLeases.remove(
              _voiceRecoveryReleasedLeases.first,
            );
          }
        }
        try {
          await api.releaseVoice(lease);
        } catch (_) {
          if (voiceRecoveryActive && active(ticket, revision)) {
            _voiceRecoveryUnreleasedLease = lease;
          }
        }
      }
    }
    if (identical(pendingRoom, candidate)) _pendingRoom = null;
    if (active(ticket, revision)) {
      _voiceAdmissionPending = false;
      notifyListeners();
    }
  }
}
