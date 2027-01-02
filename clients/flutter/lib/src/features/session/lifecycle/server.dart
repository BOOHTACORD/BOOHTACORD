import '../../../core/session/server_address.dart';
import 'controller.dart';

extension SessionServerChange on SessionController {
  Future<void> setServer(String value) async {
    final address = normalizeServerUrl(value);
    if (closing) await waitForClose();
    final ticket = scope.close();
    effects.invalidateOperations?.call();
    Future<void> clearSession() async {
      user = null;
      phase = AppPhase.signedOut;
      try {
        await effects.clearServer();
      } finally {
        if (ticket.isCurrent) changed();
      }
    }

    await closeWith(() async {
      try {
        await effects.beforeServerChange();
        await effects.closeMedia();
        await effects.closeRealtime();
        await api.setBaseUrl(address);
      } on ServerStorageFailure {
        // Storage may have cleared only some credentials. Keep this generation
        // closed even if guest cleanup itself fails.
        if (ticket.isCurrent) await clearSession();
        rethrow;
      } catch (_) {
        if (!ticket.isCurrent) rethrow;
        scope.resume(ticket);
        try {
          await effects.resume?.call();
        } catch (_) {}
        rethrow;
      }
      if (!ticket.isCurrent) return;
      effects.error(null);
      await clearSession();
    });
  }
}
