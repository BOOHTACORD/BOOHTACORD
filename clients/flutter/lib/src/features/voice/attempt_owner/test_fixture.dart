part of 'controller.dart';

// Test fixtures bypass side effects only to seed the original white-box scenarios.
// No production facade exports this capability; analyzer rejects non-test use.
@visibleForTesting
class VoiceAttemptFixture {
  VoiceAttemptFixture._(this._owner);
  final VoiceController _owner;
  @visibleForTesting
  VoiceDisconnectState get disconnect => _owner._disconnect;
  @visibleForTesting
  set closing(Future<void>? value) => _owner._closing = value;
  @visibleForTesting
  set pendingRoom(Room? value) => _owner._pendingRoom = value;
  @visibleForTesting
  set voicePhase(VoicePhase value) => _owner._voicePhase = value;
  @visibleForTesting
  set voiceChannel(GuildChannel? value) => _owner._voiceChannel = value;
  @visibleForTesting
  set room(Room? value) => _owner._room = value;
  @visibleForTesting
  set voiceEvents(EventsListener<RoomEvent>? value) =>
      _owner._voiceEvents = value;
  @visibleForTesting
  set voiceAdmissionPending(bool value) =>
      _owner._voiceAdmissionPending = value;
  @visibleForTesting
  set disposed(bool value) => _owner._disposed = value;
  @visibleForTesting
  int get operationRevision => _owner.operationRevision;
  @visibleForTesting
  set operationRevision(int value) => _owner._operationRevision = value;
  @visibleForTesting
  set voiceRecoveryTimer(Timer? value) => _owner._voiceRecoveryTimer = value;
  @visibleForTesting
  set voiceRecoveryGeneration(int value) =>
      _owner._voiceRecoveryGeneration = value;
  @visibleForTesting
  set voiceRecoveryActive(bool value) => _owner._voiceRecoveryActive = value;
  @visibleForTesting
  set voiceRecoveryUnreleasedLease(String? value) =>
      _owner._voiceRecoveryUnreleasedLease = value;
  @visibleForTesting
  set voiceRecoveryIntentId(String? value) =>
      _owner._voiceRecoveryIntentId = value;
  @visibleForTesting
  set voiceRecoveryIntentChannelId(String? value) =>
      _owner._voiceRecoveryIntentChannelId = value;
  @visibleForTesting
  set lastVoiceAdmissionFailure(Object? value) =>
      _owner._lastVoiceAdmissionFailure = value;
  @visibleForTesting
  set leaseId(String? value) => _owner._leaseId = value;
}

extension VoiceAttemptTestFixture on VoiceController {
  @visibleForTesting
  VoiceAttemptFixture get attemptFixture => VoiceAttemptFixture._(this);
}
