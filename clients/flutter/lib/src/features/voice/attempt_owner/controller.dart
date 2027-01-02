import '../background_playback/sync.dart';
import '../connection_close/recovery_policy.dart';
import '../connection_stats/poll.dart';
import '../lifecycle/types.dart';
import '../microphone/capture.dart';
import '../microphone/deafen.dart';
import '../microphone/deafen_api.dart';
import '../remote_tracks/subscriptions.dart';
import '../screen_preview/receive.dart';
import '../screen_viewer/subscription.dart';
import '../shortcuts/execute.dart';
import '../stream_notice/events.dart';
import '../volumes/apply.dart';
import '../volumes/reset.dart';
import '../../../core/session/scope.dart';
import '../../../models.dart';
import '../../../services/android_audio_devices.dart';
import '../../../services/api_client.dart';
import '../../../services/screen_thumbnail.dart';
import '../../../services/voice_connection_quality.dart';
import '../../../services/voice_lease_revocation.dart';
import '../../../services/voice_reconnect_policy.dart';
import '../../../services/voice_stream_start_tracker.dart';
import '../../../services/voice_volume_preferences.dart';
import '../../audio/devices/controller.dart';
import '../../screen/lifecycle/controller.dart';
import '../../telemetry/action_scope/action.dart';
import '../../telemetry/action_scope/failure.dart';
import '../admission/audio.dart';
import '../admission/connect_options.dart';
import '../admission/ready.dart';
import '../background_microphone/session.dart';
import '../background_playback/session.dart';
import '../connection_close/cancel_intent.dart';
import '../connection_close/observe.dart';
import '../connection_close/recovery_terminal.dart';
import '../connection_close/release_for_recovery.dart';
import '../disconnect_notice/state.dart';
import '../leases/credential_failure.dart';
import '../lifecycle/device_access_state.dart';
import '../lifecycle/media_state.dart';
import '../lifecycle/presence_state.dart';
import '../recovery_telemetry/reason.dart';
import '../recovery_telemetry/state.dart';
import '../room_events/local_tracks.dart';
import '../room_events/remote_tracks.dart';
import '../screen_viewer/selection_state.dart';
import '../sound_events/bind.dart';
import '../sound_events/livekit.dart';
import '../sound_playback/runtime.dart';
import '../voice_participant_sound_tracker.dart';
import '../voice_room_event_sounds.dart';
import '../volumes/telemetry.dart';

import 'dart:async';
import 'dart:collection';

import 'package:flutter/widgets.dart' hide ConnectionState;
import 'package:livekit_client/livekit_client.dart'
    hide ChatMessage, voiceReconnectAttemptLimit;
import 'package:uuid/uuid.dart';

export '../admission/join_user.dart';
export '../background_playback/sync.dart';
export '../connection_close/recovery_policy.dart';
export '../connection_stats/poll.dart';
export '../lifecycle/types.dart';
export '../microphone/capture.dart';
export '../microphone/deafen.dart';
export '../microphone/mode.dart';
export '../preferences/load.dart';
export '../preferences/shortcuts.dart';
export '../remote_tracks/subscriptions.dart';
export '../screen_preview/capture.dart';
export '../screen_preview/receive.dart';
export '../screen_viewer/recovery_foreground.dart';
export '../screen_viewer/recovery_manual.dart';
export '../screen_viewer/selection.dart';
export '../screen_viewer/subscription.dart';
export '../screen_viewer/subscription_recovery.dart';
export '../shortcuts/execute.dart';
export '../stream_notice/events.dart';
export '../stream_notice/preferences.dart';
export '../volumes/apply.dart';
export '../volumes/change.dart';
export '../volumes/mute.dart';
export '../volumes/read.dart';
export '../volumes/reset.dart';

part 'admission/enable.dart';
part 'admission/failure.dart';
part 'admission/finalize.dart';
part 'admission/join.dart';
part 'admission/prepare.dart';
part 'admission/record_failure.dart';
part 'admission/settle_intent.dart';
part 'admission/setup_room.dart';
part 'background_microphone/admission.dart';
part 'connection_close/cancel_recovery.dart';
part 'connection_close/cleanup.dart';
part 'connection_close/disconnect.dart';
part 'connection_close/dispose_events.dart';
part 'connection_close/leave.dart';
part 'connection_close/recovery.dart';
part 'connection_close/recovery_complete.dart';
part 'disconnect_notice/control.dart';
part 'lease_events/revocation.dart';
part 'microphone/ptt.dart';
part 'microphone/toggle.dart';
part 'preferences/clear.dart';
part 'room_events/bind.dart';
part 'room_events/connection.dart';
part 'state.dart';
part 'attempt_state.dart';
part 'disconnect_view.dart';
part 'test_fixture.dart';

class VoiceController extends VoiceState {
  VoiceController(
    super.api,
    super.scope,
    super.audio,
    super.screen, {
    required super.readUser,
    required super.reportError,
    required super.formatError,
    Room Function(RoomOptions)? roomFactory,
    Future<void> Function(Room, MediaDevice)? audioOutputDeviceSetter,
    MicrophoneForegroundSession? microphoneForeground,
    VoicePlaybackForegroundSession? voicePlaybackForeground,
  }) : audioOutputDeviceSetter =
           audioOutputDeviceSetter ??
           ((room, device) => room.setAudioOutputDevice(device)),
       microphoneForeground =
           microphoneForeground ?? MicrophoneForegroundSession(),
       voicePlaybackForeground =
           voicePlaybackForeground ?? VoicePlaybackForegroundSession(),
       super(
         createRoom: roomFactory ?? ((options) => Room(roomOptions: options)),
       ) {
    this.microphoneForeground.onStopped = backgroundMicrophoneStopped;
    this.voicePlaybackForeground.onStopped = backgroundPlaybackStopped;
    _playbackLifecycle = AppLifecycleListener(
      onStateChange: (state) {
        if (state == AppLifecycleState.resumed &&
            voicePlaybackBackgroundUnavailable &&
            room != null &&
            !deafened) {
          unawaited(syncVoicePlaybackForeground());
        }
      },
    );
  }
  late final AppLifecycleListener _playbackLifecycle;
  final MicrophoneForegroundSession microphoneForeground;
  final VoicePlaybackForegroundSession voicePlaybackForeground;
  final Future<void> Function(Room, MediaDevice) audioOutputDeviceSetter;
  final Map<String, RemoteTrackPublication> screenThumbnailPublications = {};
  static const voiceStreamSoundPreferenceKey = 'voice-screen-start-sound:v1';
  static const voiceRoomEventSoundPreferenceKey = 'voice-room-event-sounds:v1';
  @override
  void dispose() {
    _playbackLifecycle.dispose();
    sounds.dispose();
    soundObserver?.pause();
    soundObserver = null;
    cancelVoiceRecovery();
    unawaited(microphoneForeground.dispose());
    unawaited(voicePlaybackForeground.dispose());
    unawaited(flushVoiceVolumes());
    cancelVoiceShortcuts(release: true);
    _disconnect.reset();
    _disposed = true;
    _operationRevision++;
    unawaited(screenViewerPresence.clear());
    clearScreenPreviewReceivers();
    remoteScreenViewerRecoveryTimer?.cancel();
    remoteScreenViewerRecoveryTimer = null;
    remoteScreenViewerRecoveryDeadline.reset();
    remoteScreenViewerRecoveryAttempt = 0;
    remoteScreenViewerRecoveryInFlightGeneration = null;
    remoteScreenViewerRecoveryPublication = null;
    remoteScreenViewerRecoveryIsCurrent = null;
    selectedRemoteScreenViewerIdentity = null;
    screenThumbnails.clear();
    screenThumbnailPublications.clear();
    stopVoiceConnectionStatsPolling();
    clearVoiceStreamNotice(resetTracker: true, notify: false);
    voiceParticipantSoundTracker.reset();
    final connected = room;
    final pending = pendingRoom;
    final lease = leaseId;
    final ticket = scope.capture();
    _room = null;
    _pendingRoom = null;
    _leaseId = null;
    _voiceAdmissionPending = false;
    unawaited(_disposeCapturedAttempt(connected, pending, lease, ticket));
    super.dispose();
  }

  Future<void> _disposeCapturedAttempt(
    Room? connected,
    Room? pending,
    String? lease,
    SessionTicket ticket,
  ) async {
    // Capture before the first await. A disposed owner never adopts a new Room.
    try {
      await Future.wait([
        disposeVoiceEvents(),
        for (final target in {connected, pending})
          if (target != null) target.disconnect(),
      ]);
    } catch (_) {
      // A local SDK teardown failure must not retain the captured server lease.
    }
    if (lease != null && ticket.isCurrent) {
      try {
        await api.releaseVoice(lease);
      } catch (_) {}
    }
  }
}
