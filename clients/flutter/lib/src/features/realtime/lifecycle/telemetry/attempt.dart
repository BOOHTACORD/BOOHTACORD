import '../../../telemetry/action_scope/action.dart';
import '../../../telemetry/action_scope/session.dart';

ActionScope nextRealtimeFlow(
  ActionScope? previous,
  TelemetrySession session, {
  required bool reconnect,
  required bool enabled,
}) {
  final name = reconnect ? 'realtime.reconnect' : 'realtime.connect';
  if (previous != null &&
      previous.name == name &&
      identical(previous.session, session) &&
      previous.enabled == enabled) {
    return previous.retry();
  }
  return ActionScope(name, session, enabled: enabled);
}
