import 'package:boohtacord_desktop/src/features/voice/lifecycle/types.dart';
import 'package:boohtacord_desktop/src/features/audio/microphone_controls/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart' as lk;

import '../participant_actions/fixture.dart';

class SpeakingFlag extends ValueNotifier<bool> {
  SpeakingFlag() : super(false);
  bool get listening => hasListeners;
}

class Local extends Fake implements lk.LocalParticipant {
  final changes = SpeakingFlag();
  bool get listening => changes.listening;
  bool publishing = true;
  @override
  bool get isSpeaking => changes.value;
  @override
  bool isMicrophoneEnabled() => publishing;
  @override
  void addListener(VoidCallback listener) => changes.addListener(listener);
  @override
  void removeListener(VoidCallback listener) =>
      changes.removeListener(listener);
}

class Mic extends Fake
    implements lk.RemoteTrackPublication<lk.RemoteAudioTrack> {
  @override
  bool muted = false;
}

class Remote extends Peer {
  @override
  bool isSpeaking = false;
  final mic = Mic();
  @override
  List<Mic> get audioTrackPublications => [mic];
  @override
  List<Publication> get videoTrackPublications => const [];
}

class Meter extends NativeMicrophoneControls {
  Meter() : super(invoke: (_, _) async => null);

  void sample({bool open = true, double db = -30}) {
    status = 'active';
    gateOpen = open;
    levelDb = db;
    notifyListeners();
  }
}

class SidebarState extends TestState {
  @override
  final Meter microphoneControlsRuntime = Meter();
  SidebarState() : super(TestApi());
  @override
  VoicePhase voicePhase = VoicePhase.connected;
}
