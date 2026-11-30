import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../core/session/scope.dart';
import '../../../models.dart';
import '../../../services/api_client.dart';
import '../../../services/voice_volume_preferences.dart';
import '../../../services/voice_stream_start_tracker.dart';
import '../../../services/screen_thumbnail.dart';
import '../../audio/devices/controller.dart';
import '../../screen/lifecycle/controller.dart';
import '../volumes/telemetry.dart';
import '../disconnect_notice/state.dart';
import '../screen_viewer/selection_state.dart';
import 'device_access_state.dart';
import 'media_state.dart';
import 'recovery_state.dart';
import 'presence_state.dart';
import '../voice_participant_sound_tracker.dart';
import '../voice_room_event_sounds.dart';
import '../sound_playback/runtime.dart';
import '../sound_events/livekit.dart';

abstract class VoiceState extends ChangeNotifier
    with
        VoiceScreenViewerSelectionState,
        VoiceMediaState,
        VoiceDeviceAccessState,
        VoiceRecoveryState,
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
  final disconnect = VoiceDisconnectState();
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
  String? _leaseId;
  String? get leaseId => _leaseId;
  set leaseId(String? value) {
    if (_leaseId != value) {
      unawaited(screen.previewLeaseChanged(_leaseId = value));
    }
  }

  bool listenerOnly = false;
  bool voiceAdmissionPending = false;
  final Map<String, String> revokedVoiceLeasesDuringJoin = {};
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
