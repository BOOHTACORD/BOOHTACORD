part of 'controller.dart';

abstract class VoiceState extends ChangeNotifier
    with
        VoiceScreenViewerSelectionState,
        VoiceMediaState,
        VoiceDeviceAccessState,
        VoiceAttemptState,
        VoiceScreenPresenceState {
  VoiceState(
    this.api,
    this.scope,
    this.audio,
    this.screen, {
    required this.readUser,
    required this.reportError,
    required this.formatError,
    required this.createRoom,
  });
  @override
  final ApiClient api;
  final SessionScope scope;
  RoomSoundObserver? soundObserver;
  late final sounds = VoiceSoundRuntime(
    api.transport,
    scope,
    () => deafened,
    () => selectedAudioOutputId,
    () => audio.audioOutputDevices
        .where((d) => d.deviceId == selectedAudioOutputId)
        .firstOrNull
        ?.label,
  );
  @override
  final AudioDeviceController audio;
  @override
  final ScreenShareController screen;
  final SessionUser? Function() readUser;
  final void Function(String?) reportError;
  final String Function(Object) formatError;
  final Room Function(RoomOptions) createRoom;
  final VoiceDisconnectState _disconnect = VoiceDisconnectState();
  late final VoiceDisconnectView disconnect = VoiceDisconnectView._(
    _disconnect,
  );
  set error(String? value) => reportError(
    disconnect.notice?.source == 'server'
        ? disconnect.notice!.message
        : disconnect.notice?.source == 'local'
        ? null
        : value,
  );
  bool active(SessionTicket ticket, int revision) =>
      !disposed && ticket.isActive && revision == operationRevision;
  @override
  void notifyListeners() {
    if (!disposed) super.notifyListeners();
  }

  VoiceVolumePreferences? voiceVolumePreferences;
  String? voiceVolumeWarning;
  final volumeTelemetry = VolumeTelemetry();
  final Set<String> mutedScreenShareAudioIdentities = <String>{};
  final Map<String, int> transientScreenShareVolumes = <String, int>{};
  bool listenerOnly = false;
  Timer? voiceStreamNoticeTimer;
  Timer? voiceConnectionStatsTimer;
  int voiceConnectionStatsRevision = 0;
  bool voiceConnectionStatsBusy = false;
  final VoiceStreamStartTracker voiceStreamStartTracker =
      VoiceStreamStartTracker();
  late final VoiceParticipantSoundTracker voiceParticipantSoundTracker =
      VoiceParticipantSoundTracker(
        (event) => playVoiceRoomEventSound(enabled: false, event: event),
      );
  ScreenThumbnailCaptureQueue get screenThumbnailCaptureQueue =>
      screen.captureQueue;
}
