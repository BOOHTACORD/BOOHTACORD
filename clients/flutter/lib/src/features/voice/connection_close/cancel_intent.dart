import 'dart:async';

import '../../../core/http/api_failure.dart';
import '../lifecycle/controller.dart';

// Retrying cancellation cannot publish media or transfer another lease.
void cancelPendingVoiceIntent(
  VoiceController owner,
  String id,
  String channel,
) {
  final ticket = owner.scope.capture();
  Future<void> run() async {
    var seconds = 1;
    while (ticket.isCurrent && !owner.disposed) {
      try {
        await owner.api.cancelVoiceRecoveryIntent(id, channel);
        return;
      } on UnsupportedError {
        return;
      } on ApiFailure catch (error) {
        if ({400, 401, 403, 404}.contains(error.status)) return;
      } catch (_) {
        // Retry transport failures while the same account session is active.
      }
      await Future<void>.delayed(Duration(seconds: seconds));
      seconds = seconds < 16 ? seconds * 2 : 30;
    }
  }

  unawaited(run());
}
