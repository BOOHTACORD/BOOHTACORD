import '../controller.dart';

void beginRealtimeRecoveryTiming(RealtimeController owner) {
  if (owner.hadConnection) owner.recoveryWatch ??= Stopwatch()..start();
}

void finishRealtimeRecoveryTiming(RealtimeController owner) {
  final watch = owner.recoveryWatch;
  if (watch == null) return;
  watch.stop();
  owner.handshake?.span?.setIntAttribute(
    'app.realtime.recovery.duration_ms',
    watch.elapsedMilliseconds.clamp(0, 604800000).toInt(),
  );
  owner.recoveryWatch = null;
}

void resetRealtimeRecoveryTiming(RealtimeController owner) {
  owner.recoveryWatch?.stop();
  owner.recoveryWatch = null;
  owner.hadConnection = false;
}
