import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart';
import 'package:window_manager/window_manager.dart';

import 'src/app.dart';
import 'src/features/session/startup/native_startup.dart';
import 'src/features/updates/controller.dart';
import 'src/desktop_window_options.dart';
import 'src/services/api_client.dart';
import 'src/services/third_party_audio_licenses.dart';
import 'src/services/client_telemetry.dart';
import 'src/telemetry/traced_app_state.dart';
import 'src/app/desktop_updates/bootstrap.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerThirdPartyAudioLicenses();
  late final api = ApiClient();
  late final state = TracedAppState(
    api,
    audioDeviceBootstrap: Platform.isMacOS
        ? () async {
            // Apply the same WebRTC options as a normal LiveKit startup before
            // the plugin bootstrap makes its process-wide factory and ADM.
            await LiveKitClient.initialize();
            await rtc.ensurePeerConnectionFactoryReady();
          }
        : null,
  );
  runApp(
    NativeStartup(
      platform: _preparePlatform,
      prepare: (current) async {
        final updates = await createNativeUpdateController(state, current);
        return () {
          ClientTelemetry.session = api.transport.session.telemetry;
          unawaited(_restore(state, updates));
          return BoohtacordApp(state: state, updates: updates);
        };
      },
      telemetry: () => ClientTelemetry.initialize(api.submitClientSpans),
    ),
  );
}

Future<void> initializeAndroidWebRtc() => rtc.WebRTC.initialize(
  options: {'androidUseHardwareNoiseSuppression': false},
  timeout: NativeStartup.deadline,
);

Future<void> _preparePlatform(StartupActive current) async {
  if (Platform.isAndroid) await initializeAndroidWebRtc();
  if (Platform.isMacOS || Platform.isWindows) {
    await windowManager.ensureInitialized();
    if (!current()) return;
    await windowManager.waitUntilReadyToShow(desktopWindowOptions);
    if (!current()) return;
    await windowManager.show();
    if (current()) await windowManager.focus();
  }
}

Future<void> _restore(TracedAppState state, UpdateController updates) async {
  final initialization = state.initialize();
  await updates.acknowledgeLocalBootstrap();
  await initialization;
  updates.start();
}
