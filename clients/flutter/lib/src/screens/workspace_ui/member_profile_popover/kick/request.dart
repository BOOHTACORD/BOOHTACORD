import '../../../../core/session/scope.dart';
import '../../native_bindings.dart';
import 'feedback.dart';

// Reopening a profile or actions menu must not start a second request.
// The SDK participant owns the identity boundary, including reconnects.
class KickRequest {
  KickRequest._(this.ticket, this.actor, this.target, this.channel);
  static final _pending = Expando<KickRequest>();
  final SessionTicket ticket;
  final String? actor;
  final String target, channel;
  final _response = Completer<KickFeedback>();
  Future<KickFeedback> get response => _response.future;

  static KickRequest? pending(
    AppState state,
    RemoteParticipant peer,
    String target,
  ) {
    final item = _pending[peer];
    return item != null &&
            item.ticket.isActive &&
            item.target == target &&
            state.user?.isAdmin == true &&
            state.user?.accountId == item.actor &&
            item.channel == state.voiceChannel?.id
        ? item
        : null;
  }

  static Future<KickFeedback> send(
    AppState state,
    RemoteParticipant peer,
    String target,
    String channel,
    bool checking,
  ) async {
    final existing = pending(state, peer, target);
    if (existing != null) return existing.response;
    final request = KickRequest._(
      state.session.scope.capture(),
      state.user?.accountId,
      target,
      channel,
    );
    _pending[peer] = request;
    late final KickFeedback result;
    try {
      result = checking
          ? KickFeedback.verify(
              await state.api.voiceParticipants(),
              channel,
              target,
            )
          : KickFeedback.result(
              await state.api.kickAdminVoiceParticipant(target),
            );
    } catch (cause) {
      result =
          checking &&
              !(cause is ApiFailure && [401, 403].contains(cause.status))
          ? KickFeedback.unavailable
          : KickFeedback.failure(cause);
    }
    if (identical(_pending[peer], request)) _pending[peer] = null;
    request._response.complete(result);
    return result;
  }
}
