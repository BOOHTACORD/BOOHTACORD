import '../lifecycle/controller.dart';
import 'observe.dart';
export 'cleanup.dart';
export 'dispose_events.dart';

extension VoiceConnectionCloseLeave on VoiceController {
  Future<void> leaveVoice({bool explicit = true}) {
    sounds.silence();
    soundObserver?.pause();
    soundObserver = null;
    if (explicit) cancelVoiceRecovery(reason: 'user');
    if (explicit &&
        (room != null || voiceAdmissionPending || disconnect.notice != null)) {
      voiceStatusDismissedAfterLeave = true;
      disconnect.local();
      error = null;
    }
    final previous = closing;
    if (previous != null) {
      // A user Leave while transport cleanup is in progress must invalidate
      // the pending automatic recovery, not let its completion restart media.
      if (!explicit) return previous;
      operationRevision++;
      disconnect.local();
      return previous.whenComplete(() {
        if (!disposed && room == null && !voiceAdmissionPending) {
          voiceChannel = null;
          voicePhase = VoicePhase.idle;
          error = null;
          notifyListeners();
        }
      });
    }
    if (leaseId != null) {
      disconnect.bind(leaseId!, voiceChannel?.id ?? disconnect.channelId ?? '');
    }
    final revision = ++operationRevision;
    final operation = explicit
        ? observeVoiceLeave(this, () => closeVoice(revision))
        : closeVoice(revision);
    closing = operation;
    return operation.whenComplete(() {
      if (identical(closing, operation)) closing = null;
    });
  }
}
