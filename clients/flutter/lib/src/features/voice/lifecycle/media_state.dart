import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../models.dart';
import '../audio_diagnostics/model.dart';
import '../microphone/shortcut.dart';
import 'types.dart';

mixin VoiceMediaState {
  int microphoneRevision = 0;
  Future<void> microphoneTail = Future<void>.value();
  Future<void>? closing;
  Room? pendingRoom;
  VoicePhase voicePhase = VoicePhase.idle;
  bool voiceStatusDismissedAfterLeave = false;
  GuildChannel? voiceChannel;
  bool microphoneMuted = false;
  bool microphoneAllowed = true;
  bool microphoneUnavailable = false;
  bool voicePlaybackBackgroundUnavailable = false;
  bool deafened = false;
  bool deafenChanging = false;
  bool voiceStreamSoundEnabled = true;
  bool voiceRoomEventSoundsEnabled = true;
  bool voiceStreamStartNotice = false;
  AudioActivationMode audioActivationMode = AudioActivationMode.vad;
  int? pushToTalkKeyId;
  String? pushToTalkKeyLabel;
  VoiceShortcutBinding? microphoneShortcut;
  VoiceShortcutBinding? deafenShortcut;
  String? voiceShortcutStatus;
  String? audioActivationError;
  bool pushToTalkPressed = false;
  bool get usesTouchPushToTalk =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS);
  bool mutedBeforeDeafen = false;
  bool microphoneMutedBeforePtt = false;
  Room? room;
  int? voicePingMs;
  VoiceAudioDiagnostics? voiceAudioDiagnostics;
  EventsListener<RoomEvent>? voiceEvents;
}
