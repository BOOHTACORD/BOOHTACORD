import 'dart:async';

import 'controller.dart';
import 'session_deadline.dart';
import '../../telemetry/action_scope/action.dart';
import '../../../services/client_telemetry.dart';
import 'telemetry/recovery_duration.dart';

extension RealtimeRecovery on RealtimeController {
  void retryNow() {
    if (!admission()()) return;
    if (socket != null || connecting) return;
    sessionDeadline?.cancel();
    sessionDeadline = null;
    generation++;
    checkingSession = false;
    retry?.cancel();
    retry = null;
    unawaited(connect());
  }

  void handleClosed({String outcome = 'failed', String reason = 'network'}) {
    beginRealtimeRecoveryTiming(this);
    recoveryTrigger = reason;
    liveness?.stop();
    liveness = null;
    sessionDeadline?.cancel();
    sessionDeadline = null;
    socketAttempt.end();
    handshake?.finish(outcome, reason: reason);
    handshake = null;
    readyTimeout?.cancel();
    readyTimeout = null;
    delivery.disconnected();
    screenTelemetry.clear();
    final previous = socket;
    final previousSubscription = subscription;
    if (previousSubscription != null) unawaited(previousSubscription.cancel());
    generation++;
    socket = null;
    subscription = null;
    connected = false;
    connecting = false;
    checkingSession = false;
    if (previous != null) unawaited(previous.close().catchError((Object _) {}));
    invalidatePresence();
    changed();
    unawaited(checkSession());
  }

  Future<void> checkSession() async {
    final active = admission();
    if (!active() || checkingSession) return;
    checkingSession = true;
    final flow = ActionScope(
      'realtime.session_check',
      api.transport.session.telemetry,
      enabled: ClientTelemetry.enabled,
    );
    flow.step('authorize');
    final deadline = RealtimeSessionDeadline(
      (abort, pending) =>
          api.currentRealtimeSession(abort, () => pending() && active()),
    );
    sessionDeadline = deadline;
    try {
      final account = await deadline.result.future;
      if (!active()) {
        flow.finish('superseded', reason: 'generation_changed');
        return;
      }
      if (account == null) {
        flow.finish('rejected', reason: 'auth_revoked');
        await expire();
        return;
      }
      flow.finish('success');
    } catch (error) {
      // A transient REST failure does not establish expiration.
      if (!active()) {
        flow.finish('superseded', reason: 'generation_changed');
        return;
      }
      flow.finish(
        error is TimeoutException ? 'timeout' : 'failed',
        reason: 'session_check_inconclusive',
      );
    } finally {
      if (identical(sessionDeadline, deadline)) sessionDeadline = null;
      if (active()) checkingSession = false;
    }
    if (active()) scheduleRetry();
  }

  void scheduleRetry() {
    final active = admission();
    if (!active() || retry != null || socket != null || connecting) return;
    invalidatePresence();
    final ceilingMs = (1000 * (1 << attempt.clamp(0, 5))).clamp(1000, 30000);
    final delay = Duration(
      milliseconds: (ceilingMs * (0.5 + jitter().clamp(0, 1) * 0.5)).round(),
    );
    attempt = (attempt + 1).clamp(0, 30);
    retry = Timer(delay, () {
      retry = null;
      if (active()) unawaited(connect());
    });
    changed();
  }
}
