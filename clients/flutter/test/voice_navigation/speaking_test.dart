import 'package:boohtacord_desktop/src/features/voice/lifecycle/types.dart';
import 'package:flutter_test/flutter_test.dart';

import 'speaking_fakes.dart';
import 'speaking_fixture.dart';

void main() {
  testWidgets('Windows sidebar follows each speaker without moving avatars', (
    t,
  ) async {
    final ui = Sidebar();
    await ui.start(t);
    final position = t.getCenter(find.text('Вы'));
    ui.expectRings(t);
    ui.local.changes.value = true;
    await t.pump();
    await ui.expectPaintedRing(t, self: true);
    ui.expectRings(t, self: true);
    expect(t.getCenter(find.text('Вы')), position);
    ui.peer.isSpeaking = true;
    await ui.show(t);
    ui.expectRings(t, self: true, remote: true);
    ui.local.changes.value = false;
    await t.pump();
    await ui.expectPaintedRing(t, self: false);
    ui.expectRings(t, remote: true);
    ui.peer.mic.muted = true;
    await ui.show(t);
    ui.expectRings(t);
  });

  testWidgets(
    'local VAD while LiveKit is silent requires an active publication',
    (t) async {
      final ui = Sidebar();
      await ui.start(t);
      final mic = ui.state.microphoneControlsRuntime;
      mic.sample();
      await t.pump();
      ui.expectRings(t, self: true);
      mic.sample(open: false);
      await t.pump();
      ui.expectRings(t);
      mic.gateOpen = true;
      for (final change in [
        () => ui.state.voice.microphoneAllowed = false,
        () => ui.local.publishing = false,
        () => ui.state.microphoneMuted = true,
        () => ui.state.microphoneUnavailable = true,
        () => ui.state.deafened = true,
        () => ui.state.voicePhase = VoicePhase.reconnecting,
        () => mic.status = 'error',
      ]) {
        change();
        await ui.show(t);
        ui.expectRings(t);
        ui.state.voice.microphoneAllowed = true;
        ui.local.publishing = true;
        ui.state.microphoneMuted = false;
        ui.state.microphoneUnavailable = false;
        ui.state.deafened = false;
        ui.state.voicePhase = VoicePhase.connected;
      }
    },
  );

  testWidgets(
    'push to talk needs the key and audible input for local fallback',
    (t) async {
      final ui = Sidebar();
      ui.state.audioActivationMode = AudioActivationMode.ptt;
      await ui.start(t);
      final mic = ui.state.microphoneControlsRuntime;
      mic.sample();
      await t.pump();
      ui.expectRings(t);
      ui.state.pushToTalkPressed = true;
      mic.sample(db: -90);
      await t.pump();
      ui.expectRings(t);
      mic.sample();
      await t.pump();
      ui.expectRings(t, self: true);
      mic.pause();
      await t.pump();
      ui.expectRings(t);
      ui.local.changes.value = true;
      await t.pump();
      ui.expectRings(t, self: true);
      ui.state.microphoneMuted = true;
      await ui.show(t);
      ui.expectRings(t);
    },
  );

  testWidgets('rejoining replaces the participant listener', (t) async {
    final ui = Sidebar();
    await ui.start(t);
    final old = ui.local;
    old.changes.value = true;
    await t.pump();
    ui.expectRings(t, self: true);
    ui.local = Local();
    addTearDown(ui.local.changes.dispose);
    await ui.show(t);
    ui.expectRings(t);
    expect(old.listening, isFalse);
    ui.local.changes.value = true;
    await t.pump();
    ui.expectRings(t, self: true);
  });
}
