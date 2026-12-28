import 'dart:convert';

import 'package:boohtacord_desktop/src/services/voice_volume_preferences.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<VoiceVolumePreferences> openLevels([String owner = 'owner']) =>
    VoiceVolumePreferences.open(owner, origin: 'https://guild.example');

void main() {
  test('keeps participant levels per signed-in and remote account', () async {
    SharedPreferences.setMockInitialValues({});
    final owner = await openLevels();
    final other = await openLevels('other');

    await owner.setParticipant('remote-a', 175);
    await owner.setParticipant('remote-b', 25);

    expect(owner.participant('remote-a'), 175);
    expect(owner.participant('remote-b'), 25);
    expect(other.participant('remote-a'), 100);
    expect((await openLevels()).participant('remote-a'), 175);
  });

  test('clamps levels and preserves a saved screen level', () async {
    SharedPreferences.setMockInitialValues({
      'voice-volume:v2:https%3A%2F%2Fguild.example:owner': jsonEncode({
        'version': 2,
        'volumes': {
          'remote-a': {'participant': 250, 'screen': 160},
        },
      }),
    });
    final preferences = await openLevels();
    expect(preferences.participant('remote-a'), 200);

    await preferences.setParticipant('remote-a', -20);
    await preferences.setScreen('remote-a', 190);

    expect(preferences.participant('remote-a'), 0);
    expect(preferences.screen('remote-a'), 190);
    final storage = await SharedPreferences.getInstance();
    expect(jsonDecode(storage.getString(preferences.key)!), {
      'version': 2,
      'volumes': {
        'remote-a': {'participant': 0, 'screen': 190, 'lastNonZero': 200},
      },
    });
  });

  test(
    'mute, restore and reset survive reopen without changing other levels',
    () async {
      const origin = 'https://guild.example';
      SharedPreferences.setMockInitialValues({
        'voice-volume:v2:https%3A%2F%2Fguild.example:owner': jsonEncode({
          'version': 2,
          'volumes': {
            'a': {'participant': 135, 'screen': 65},
            'b': {'participant': 0, 'screen': 120},
          },
        }),
      });
      Future<VoiceVolumePreferences> open() =>
          VoiceVolumePreferences.open('owner', origin: origin);
      final prefs = await open();
      expect(prefs.lastNonZero('b'), 100);
      await Future.wait([
        prefs.setParticipant('a', 0),
        prefs.setParticipant('a', 0),
        prefs.setScreen('a', 55),
      ]);
      final next = await open();
      expect(next.participant('a'), 0);
      expect(next.lastNonZero('a'), 135);
      await Future.wait([
        next.setParticipant('a', next.lastNonZero('a')),
        next.setParticipant('a', 100),
        next.setParticipant('b', 67),
        next.setParticipant('b', 0),
      ]);
      final finalState = await open();
      expect(finalState.participant('a'), 100);
      expect(finalState.lastNonZero('a'), 100);
      expect(finalState.screen('a'), 55);
      expect(finalState.screen('b'), 120);
      expect(finalState.lastNonZero('b'), 67);
      await finalState.reset();
      expect(finalState.lastNonZero('b'), 100);
    },
  );

  test('fast changes persist the final level', () async {
    SharedPreferences.setMockInitialValues({});
    final preferences = await openLevels();

    await Future.wait([
      for (final level in [40, 70, 125, 190])
        preferences.setParticipant('remote-a', level),
    ]);

    expect((await openLevels()).participant('remote-a'), 190);
  });
}
