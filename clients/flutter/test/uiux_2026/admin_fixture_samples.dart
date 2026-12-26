part of 'admin_synthetic_api.dart';

AdminScreenSample _screenSample() => AdminScreenSample(
  platform: 'android_native',
  direction: 'receiver',
  state: 'stalled',
  sampledAtUtc: DateTime.now().toUtc(),
  frameWidth: 540,
  frameHeight: 1170,
  decodedFps: 14.5,
  presentedFps: 12,
  bitrateKbps: 109.5,
  jitterMs: 4,
  packetsLost: 2,
  droppedFrames: 1,
  rttMs: 36,
);

TelemetrySettings _telemetrySettings() => TelemetrySettings.fromJson({
  'installation_id': 'synthetic',
  'mode': 'local_only',
  'state': 'disabled',
  'registered': false,
  'queued': 0,
  'dropped': 0,
});

AdminReadiness _serviceReadiness() {
  final now = DateTime.now().toUtc();
  final probe = AdminReadinessProbe(
    status: 'ready',
    reason: null,
    sampledAt: now,
    pendingRevocations: 0,
    availableBytes: 1024,
    totalBytes: 2048,
    reservedBytes: 0,
    protectedBytes: 0,
    headroomBytes: 1024,
  );
  return AdminReadiness(
    status: 'ready',
    checkedAt: now,
    database: probe,
    sfu: probe,
    storage: probe,
  );
}
