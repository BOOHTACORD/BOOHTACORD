part of '../controller.dart';

class CancelledVoiceAdmission implements Exception {}

extension VoiceAdmissionPrepare on VoiceController {
  void checkAdmission(SessionTicket ticket, int revision, String lease) {
    if (!active(ticket, revision)) throw CancelledVoiceAdmission();
    final reason = _revokedVoiceLeasesDuringJoin[lease];
    if (reason != null) {
      throw VoiceLeaseRevocation(leaseId: lease, reason: reason);
    }
  }

  Future<void> loadVoiceVolumes(
    SessionTicket ticket,
    int revision,
    String lease,
  ) async {
    final account = readUser();
    if (account == null) return;
    await flushVoiceVolumes();
    checkAdmission(ticket, revision, lease);
    final preferences = await VoiceVolumePreferences.open(
      account.accountId,
      origin: api.baseUrl,
    );
    checkAdmission(ticket, revision, lease);
    if (readUser()?.accountId != account.accountId ||
        !preferences.belongsTo(account.accountId, api.baseUrl)) {
      throw CancelledVoiceAdmission();
    }
    voiceVolumePreferences = preferences;
    volumePreferenceOutcome(preferences.status);
  }

  ({int revision, int disconnectGeneration})? prepareVoiceAdmission(
    GuildChannel channel,
    SessionTicket ticket,
    int admittedRevision,
  ) {
    if (!active(ticket, admittedRevision) ||
        channel.admissionClosed ||
        voiceAdmissionPending ||
        (voiceChannel?.id == channel.id && room != null)) {
      return null;
    }
    _disconnect.selectChannel(channel.id);
    if (disconnect.notice?.reconnectAllowed == false) return null;
    _disconnect.reset();
    _revokedVoiceLeasesDuringJoin.clear();
    _disconnect.channelId = channel.id;
    final disconnectGeneration = disconnect.generation;
    final revision = ++_operationRevision;
    unawaited(screenViewerPresence.clear());
    clearScreenPreviewReceivers();
    screenThumbnails.clear();
    screenThumbnailPublications.clear();
    selectedRemoteScreenViewerIdentity = null;
    transientScreenShareVolumes.clear();
    _voicePhase = VoicePhase.joining;
    voiceStatusDismissedAfterLeave = false;
    voicePingMs = null;
    _voiceAdmissionPending = true;
    microphoneUnavailable = false;
    error = null;
    notifyListeners();
    return (revision: revision, disconnectGeneration: disconnectGeneration);
  }
}
