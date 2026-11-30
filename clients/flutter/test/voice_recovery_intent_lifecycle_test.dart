import 'dart:async';

import 'package:boohtacord_desktop/src/features/voice/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/voice/leases/credential_failure.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'voice_scope/api.dart';
import 'voice_scope/fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('retries one recovery intent and cancels it on Leave', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    const native = MethodChannel('FlutterWebRTC.Method');
    const audio = MethodChannel('boohtacord/audio_devices');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(native, (_) async => null);
    messenger.setMockMethodCallHandler(audio, (_) async => null);
    final harness = VoiceHarness(
      account: const SessionUser(accountId: 'account-1', role: 'MEMBER'),
    );
    addTearDown(() async {
      await harness.dispose();
      messenger.setMockMethodCallHandler(native, null);
      messenger.setMockMethodCallHandler(audio, null);
    });
    harness.owner.recoverVoiceChannel(
      channel,
      previousLease: null,
      listen: true,
      restoreDeafen: false,
    );
    await tester.pump(const Duration(seconds: 1));
    harness.api.credential.completeError(TimeoutException('lost response'));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pump(const Duration(seconds: 2));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(harness.api.requestedVoiceIntents.length, greaterThanOrEqualTo(2));
    final id = harness.api.requestedVoiceIntents.first;
    expect(id, isNotNull);
    expect(
      harness.api.requestedVoiceIntents.every((value) => value == id),
      isTrue,
    );
    expect(
      harness.api.requestedVoiceTransfers.every((value) => !value),
      isTrue,
    );
    harness.owner.cancelVoiceRecovery(reason: 'user');
    await tester.pump();
    expect(harness.api.cancelledVoiceIntents, ['$id:${channel.id}']);
  });
  testWidgets('a known released credential lease gets a fresh intent', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    const native = MethodChannel('FlutterWebRTC.Method');
    const audio = MethodChannel('boohtacord/audio_devices');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(native, (_) async => null);
    messenger.setMockMethodCallHandler(audio, (_) async => null);
    final harness = VoiceHarness(
      account: const SessionUser(accountId: 'account-1', role: 'MEMBER'),
    );
    addTearDown(() async {
      await harness.dispose();
      messenger.setMockMethodCallHandler(native, null);
      messenger.setMockMethodCallHandler(audio, null);
    });
    harness.owner.recoverVoiceChannel(
      channel,
      previousLease: null,
      listen: true,
      restoreDeafen: false,
    );
    await tester.pump(const Duration(seconds: 1));
    harness.api.credential.completeError(
      const VoiceCredentialFailure(
        'known-lease',
        ApiFailure('down', status: 503),
      ),
    );
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pump(const Duration(seconds: 2));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(harness.api.requestedVoiceIntents.length, greaterThanOrEqualTo(2));
    expect(
      harness.api.requestedVoiceIntents[1],
      isNot(harness.api.requestedVoiceIntents[0]),
    );
    harness.owner.cancelVoiceRecovery();
  });
}
