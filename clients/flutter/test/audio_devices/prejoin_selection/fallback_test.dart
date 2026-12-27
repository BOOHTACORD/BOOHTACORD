import 'package:boohtacord_desktop/src/features/audio/devices/controller.dart';
import 'package:boohtacord_desktop/src/services/audio_preferences.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'automatic prejoin fallback preserves saved headset until manual selection',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.macOS;
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      const channel = MethodChannel('FlutterWebRTC.Method');
      messenger.setMockMethodCallHandler(channel, (_) async => null);
      final hardware = Hardware.instance;
      final priorInput = hardware.selectedAudioInput;
      final priorOutput = hardware.selectedAudioOutput;
      addTearDown(() {
        hardware.selectedAudioInput = priorInput;
        hardware.selectedAudioOutput = priorOutput;
        messenger.setMockMethodCallHandler(channel, null);
        debugDefaultTargetPlatformOverride = null;
      });

      SharedPreferences.setMockInitialValues({});
      final saved = await AudioPreferences.open('account-a');
      await saved.setInputDevice('usb-mic');
      await saved.setOutputDevice('usb-output');
      const input = MediaDevice('mic', 'Built-in mic', 'audioinput', null);
      const output = MediaDevice('speaker', 'Speakers', 'audiooutput', null);
      final audio =
          AudioDeviceController(
              readRoom: () => null,
              loader: () async => const [input, output],
            )
            ..preferences = saved
            ..selectedAudioInputId = saved.inputDeviceId
            ..selectedAudioOutputId = saved.outputDeviceId;
      addTearDown(audio.dispose);

      await audio.refreshAudioDevices();
      await audio.applySavedSelectionsBeforeJoin();
      expect(hardware.selectedAudioInput?.deviceId, input.deviceId);
      expect(hardware.selectedAudioOutput?.deviceId, output.deviceId);
      expect(audio.audioDeviceWarning, isNotNull);
      final restored = await AudioPreferences.open('account-a');
      expect(
        [restored.inputDeviceId, restored.outputDeviceId],
        ['usb-mic', 'usb-output'],
      );

      await audio.selectAudioInput(input.deviceId);
      await audio.selectAudioOutput(output.deviceId);
      final changed = await AudioPreferences.open('account-a');
      expect(
        [changed.inputDeviceId, changed.outputDeviceId],
        [input.deviceId, output.deviceId],
      );
    },
  );
}
