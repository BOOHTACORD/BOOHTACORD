part of '../controller.dart';

typedef _UserDeparture = ({
  Room room,
  String lease,
  String sid,
  SessionTicket ticket,
});

extension VoiceConnectionCloseLeave on VoiceController {
  // "explicit" also covers navigation, updates and account teardown.
  Future<void> leaveVoice({bool explicit = true}) => _leave(explicit);

  Future<void> leaveVoiceByUser() => _leave(true, _userDeparture());

  _UserDeparture? _userDeparture() {
    final current = room;
    final lease = leaseId;
    final ticket = scope.capture();
    if (disposed ||
        !ticket.isActive ||
        closing != null ||
        pendingRoom != null ||
        voiceAdmissionPending ||
        voiceRecoveryActive ||
        (voicePhase != VoicePhase.connected &&
            voicePhase != VoicePhase.listener) ||
        lease == null ||
        current == null ||
        current.connectionState != ConnectionState.connected) {
      return null;
    }
    final sid = current.localParticipant?.sid;
    if (sid == null || sid.isEmpty) return null;
    return (room: current, lease: lease, sid: sid, ticket: ticket);
  }

  Future<void> _leave(bool explicit, [_UserDeparture? departure]) {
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
        ? observeVoiceLeave(this, () => _closeVoice(revision, departure))
        : _closeVoice(revision, null);
    _closing = operation;
    return operation.whenComplete(() {
      if (identical(closing, operation)) _closing = null;
    });
  }
}
