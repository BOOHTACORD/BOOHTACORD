part of '../controller.dart';

extension VoiceConnectionCloseLeave on VoiceController {
  Future<void> leaveVoice({bool explicit = true}) {
    sounds.silence();
    soundObserver?.pause();
    soundObserver = null;
    if (explicit) cancelVoiceRecovery(reason: 'user');
    if (explicit &&
        (room != null || voiceAdmissionPending || disconnect.notice != null)) {
      voiceStatusDismissedAfterLeave = true;
      _disconnect.local();
      error = null;
    }
    final previous = closing;
    if (previous != null) {
      // A user Leave while transport cleanup is in progress must invalidate
      // the pending automatic recovery, not let its completion restart media.
      if (!explicit) return previous;
      _operationRevision++;
      _disconnect.local();
      return previous.whenComplete(() {
        if (!disposed && room == null && !voiceAdmissionPending) {
          _voiceChannel = null;
          _voicePhase = VoicePhase.idle;
          error = null;
          notifyListeners();
        }
      });
    }
    if (leaseId != null) {
      _disconnect.bind(
        leaseId!,
        voiceChannel?.id ?? disconnect.channelId ?? '',
      );
    }
    final revision = ++_operationRevision;
    final operation = explicit
        ? observeVoiceLeave(this, () => closeVoice(revision))
        : closeVoice(revision);
    _closing = operation;
    return operation.whenComplete(() {
      if (identical(closing, operation)) _closing = null;
    });
  }
}
