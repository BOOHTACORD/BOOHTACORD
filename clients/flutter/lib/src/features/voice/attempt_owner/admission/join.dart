part of '../controller.dart';

extension VoiceAdmissionJoin on VoiceController {
  Future<void> admitVoice(
    GuildChannel channel, {
    bool listenerOnly = false,
    bool transfer = true,
    bool restoreDeafen = false,
  }) async {
    final ticket = scope.capture();
    final admitted = operationRevision;
    final recoveryIntent = voiceRecoveryActive ? voiceRecoveryIntentId : null;
    await closing;
    final setup = prepareVoiceAdmission(channel, ticket, admitted);
    if (setup == null) return;
    _lastVoiceAdmissionFailure = null;
    final revision = setup.revision;
    final disconnectGeneration = setup.disconnectGeneration;
    Room? candidate;
    EventsListener<RoomEvent>? events;
    String? admittedLease;
    var connected = false;
    try {
      final result = await api.voiceCredential(
        channel.id,
        transfer: transfer,
        intentId: recoveryIntent,
      );
      admittedLease = result.$1;
      settleRecoveryIntent(recoveryIntent);
      if (!active(ticket, revision) ||
          disconnect.generation != disconnectGeneration) {
        throw CancelledVoiceAdmission();
      }
      microphoneAllowed = result.$2.microphoneAllowed;
      api.transport.session.telemetry.bindMediaLease(admittedLease);
      _disconnect.bind(admittedLease, channel.id);
      void check() => checkCurrentVoiceAdmission(
        ticket,
        revision,
        admittedLease!,
        disconnectGeneration,
      );
      check();
      _leaseId = admittedLease;
      await prepareVoiceAudio(
        ticket,
        revision,
        admittedLease,
        disconnectGeneration,
      );
      candidate = createRoom(voiceRoomOptions());
      _pendingRoom = candidate;
      bindVoiceRoomEvents(candidate);
      events = voiceEvents;
      ActionScope.current?.step('connect');
      await candidate.connect(
        result.$2.url,
        result.$2.token,
        connectOptions: voiceConnectOptions(),
      );
      check();
      await refreshVoiceAudioAfterConnect(
        ticket,
        revision,
        admittedLease,
        disconnectGeneration,
      );
      await applyVoiceOutputSelection(candidate);
      check();
      await setupAdmittedVoiceRoom(
        candidate,
        channel,
        listenerOnly,
        ticket,
        revision,
        check,
        restoreDeafen: restoreDeafen,
      );
      markVoiceAdmissionReady(candidate);
      connected = true;
      soundObserver?.seed();
      _lastVoiceAdmissionFailure = null;
      ActionScope.current?.step('ready');
    } catch (failure) {
      if (failure is VoiceCredentialFailure) {
        admittedLease = failure.leaseId;
        settleRecoveryIntent(recoveryIntent);
      }
      await recordVoiceAdmissionFailure(
        failure,
        admittedLease,
        ticket,
        revision,
        disconnectGeneration,
      );
    } finally {
      await finalizeVoiceAdmission(
        candidate: candidate,
        events: events,
        lease: admittedLease,
        connected: connected,
        ticket: ticket,
        revision: revision,
      );
    }
  }
}
