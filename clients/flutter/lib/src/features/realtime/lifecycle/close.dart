import 'controller.dart';
import 'telemetry/recovery_duration.dart';

extension RealtimeCleanup on RealtimeController {
  Future<void> close() async {
    liveness?.stop();
    liveness = null;
    sessionDeadline?.cancel();
    sessionDeadline = null;
    openingDeadline?.cancel();
    openingDeadline = null;
    openingClient?.close(force: true);
    openingClient = null;
    socketAttempt.end();
    handshake?.finish('cancelled', reason: 'disposed');
    handshake = null;
    previousHandshake = null;
    recoveryTrigger = null;
    resetRealtimeRecoveryTiming(this);
    generation++;
    readyTimeout?.cancel();
    readyTimeout = null;
    attempt = 0;
    retry?.cancel();
    retry = null;
    final previousSubscription = subscription;
    final previousSocket = socket;
    subscription = null;
    socket = null;
    connected = false;
    connecting = false;
    checkingSession = false;
    delivery.reset();
    screenTelemetry.clear(sessionEnded: true);
    deliveryTicket = null;
    deliveryServer = null;
    deliveryInstallation = null;
    if (!disposed) {
      invalidatePresence();
      changed();
    }
    try {
      await previousSubscription?.cancel();
    } finally {
      await previousSocket?.close();
    }
  }
}
