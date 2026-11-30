import 'package:flutter/foundation.dart';

import '../../../services/audio_preferences.dart';
import '../../audio/devices/controller.dart';
import '../../screen/lifecycle/controller.dart';

mixin VoiceDeviceAccessState {
  AudioDeviceController get audio;
  ScreenShareController get screen;

  AudioPreferences? get audioPreferences => audio.preferences;
  set audioPreferences(AudioPreferences? value) => audio.preferences = value;
  String? get selectedAudioInputId => audio.selectedAudioInputId;
  set selectedAudioInputId(String? value) => audio.selectedAudioInputId = value;
  String? get selectedAudioOutputId => audio.selectedAudioOutputId;
  set selectedAudioOutputId(String? value) =>
      audio.selectedAudioOutputId = value;
  AudioProcessingPreferences get audioProcessing => audio.audioProcessing;
  set audioProcessing(AudioProcessingPreferences value) =>
      audio.audioProcessing = value;
  String? get audioSettingsError => audio.audioSettingsError;
  set audioSettingsError(String? value) => audio.audioSettingsError = value;
  ScreenSharePhase get screenSharePhase => screen.phase;
  set screenSharePhase(ScreenSharePhase value) => screen.phase = value;
  String? get screenShareError => screen.error;
  set screenShareError(String? value) => screen.error = value;
  Map<String, Uint8List> get screenThumbnails => screen.thumbnails;
}
