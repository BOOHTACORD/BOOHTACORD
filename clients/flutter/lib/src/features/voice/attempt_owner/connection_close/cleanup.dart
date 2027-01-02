part of '../controller.dart';

extension VoiceConnectionCleanup on VoiceController {
  Future<void> _closeVoice(int revision, _UserDeparture? departure) async {
    unawaited(flushVoiceVolumes());
    final ticket = scope.capture();
    final connected = room;
    final pending = pendingRoom;
    final lease = leaseId;
    audio.nativeNoise.cancel();
    audio.nativeMicrophone.pause();
    audio.microphoneMutedIntent = true;
    final stopMicrophoneService = microphoneForeground.stop();
    final stopPlaybackService = voicePlaybackForeground.stop();
    final stopScreen = screen.stopScreenShare();
    _room = null;
    _pendingRoom = null;
    clearScreenPreviewReceivers();
    screenThumbnails.clear();
    screenThumbnailPublications.clear();
    unawaited(screenViewerPresence.clear());
    selectedRemoteScreenViewerIdentity = null;
    _leaseId = null;
    api.transport.session.telemetry.endMedia();
    _voiceAdmissionPending = false;
    stopVoiceConnectionStatsPolling();
    _voicePhase = VoicePhase.leaving;
    clearVoiceStreamNotice(resetTracker: true, notify: false);
    voiceParticipantSoundTracker.reset();
    pushToTalkPressed = false;
    notifyListeners();
    await stopScreen;
    await stopMicrophoneService;
    await stopPlaybackService;
    // A reconnect may have replaced the participant during local teardown.
    // LiveKit clears localParticipant on disconnect, so validate before it.
    final sameParticipant =
        departure != null &&
        identical(departure.room, connected) &&
        departure.lease == lease &&
        departure.room.connectionState == ConnectionState.connected &&
        departure.room.localParticipant?.sid == departure.sid;
    for (final target in {connected, pending}) {
      try {
        await target?.disconnect();
      } catch (_) {}
    }
    try {
      await AndroidAudioDevices.clearNativeOutput();
    } catch (_) {}
    await audio.nativeMicrophone.clear();
    await disposeVoiceEvents();
    if (lease != null && ticket.isCurrent) {
      try {
        final release = sameParticipant && departure.ticket.isActive
            ? api.releaseVoiceByUser(lease, departure.sid)
            : api.releaseVoice(lease);
        await release.timeout(const Duration(seconds: 5));
      } catch (_) {
        ActionScope.current?.finish('failed', reason: 'dependency');
        if (ticket.isCurrent && revision == operationRevision) {
          error = 'Сервер не подтвердил выход из голосового канала. Проверьте состояние подключения.';
        }
      }
    }
    if (!ticket.isCurrent || revision != operationRevision || disposed) return;
    voicePingMs = null;
    _voiceChannel = null;
    mutedScreenShareAudioIdentities.clear();
    transientScreenShareVolumes.clear();
    microphoneMuted = false;
    microphoneAllowed = true;
    microphoneUnavailable = false;
    voicePlaybackBackgroundUnavailable = false;
    deafened = false;
    deafenChanging = false;
    listenerOnly = false;
    mutedBeforeDeafen = false;
    microphoneMutedBeforePtt = false;
    _voicePhase =
        disconnect.notice != null && disconnect.notice!.source != 'local'
        ? VoicePhase.error
        : VoicePhase.idle;
    notifyListeners();
  }
}
