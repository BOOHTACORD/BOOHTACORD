import 'dart:async';

import 'package:flutter/foundation.dart';

import '../audio_diagnostics/model.dart';
import '../microphone/shortcut.dart';
import 'types.dart';

mixin VoiceMediaState {
  int microphoneRevision = 0;
  Future<void> microphoneTail = Future<void>.value();
  bool voiceStatusDismissedAfterLeave = false;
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
  int? voicePingMs;
  VoiceAudioDiagnostics? voiceAudioDiagnostics;
}
