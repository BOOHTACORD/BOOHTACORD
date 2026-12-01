part of 'controller.dart';

// Only this owner library can mutate an attempt. SDK objects retain identity.
mixin VoiceAttemptState {
  ScreenShareController get screen;
  Future<void>? _closing;
  Future<void>? get closing => _closing;
  Room? _pendingRoom;
  Room? get pendingRoom => _pendingRoom;
  VoicePhase _voicePhase = VoicePhase.idle;
  VoicePhase get voicePhase => _voicePhase;
  GuildChannel? _voiceChannel;
  GuildChannel? get voiceChannel => _voiceChannel;
  Room? _room;
  Room? get room => _room;
  EventsListener<RoomEvent>? _voiceEvents;
  EventsListener<RoomEvent>? get voiceEvents => _voiceEvents;
  bool _voiceAdmissionPending = false;
  bool get voiceAdmissionPending => _voiceAdmissionPending;
  bool _disposed = false;
  bool get disposed => _disposed;
  int _operationRevision = 0;
  int get operationRevision => _operationRevision;
  Timer? _voiceRecoveryTimer;
  int _voiceRecoveryGeneration = 0;
  int get voiceRecoveryGeneration => _voiceRecoveryGeneration;
  bool _voiceRecoveryActive = false;
  bool get voiceRecoveryActive => _voiceRecoveryActive;
  String? _voiceRecoveryUnreleasedLease;
  String? get voiceRecoveryUnreleasedLease => _voiceRecoveryUnreleasedLease;
  String? _voiceRecoveryIntentId;
  String? get voiceRecoveryIntentId => _voiceRecoveryIntentId;
  String? _voiceRecoveryIntentChannelId;
  String? get voiceRecoveryIntentChannelId => _voiceRecoveryIntentChannelId;
  Object? _lastVoiceAdmissionFailure;
  Object? get lastVoiceAdmissionFailure => _lastVoiceAdmissionFailure;
  String? _ownedLeaseId;
  String? get leaseId => _ownedLeaseId;
  set _leaseId(String? value) {
    if (_ownedLeaseId != value) {
      unawaited(screen.previewLeaseChanged(_ownedLeaseId = value));
    }
  }

  final Map<String, String> _revokedVoiceLeasesDuringJoin = {};
  Map<String, String> get revokedVoiceLeasesDuringJoin =>
      UnmodifiableMapView(_revokedVoiceLeasesDuringJoin);
  final Set<String> _voiceRecoveryReleasedLeases = <String>{};
  Set<String> get voiceRecoveryReleasedLeases =>
      UnmodifiableSetView(_voiceRecoveryReleasedLeases);
  VoiceRecoveryTelemetry voiceRecoveryTelemetry = VoiceRecoveryTelemetry();
}
