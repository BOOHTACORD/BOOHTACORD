import '../../conversation/lifecycle/controller.dart';

extension ConversationRetryTextSend on ConversationController {
  Future<bool> retryTextSend(String clientMessageId) async {
    final active = admission(selection: false);
    if (!active()) return false;
    final pending = pendingTextSends[clientMessageId];
    if (pending == null ||
        pending.sendStatus != MessageSendStatus.failed ||
        selectedChannel?.id != pending.channelId) {
      return false;
    }
    if (!isReady() ||
        pending.authorId != user?.accountId ||
        sendOrigins[clientMessageId] != api.transport.session.baseUrl ||
        blockedSendRetries.contains(clientMessageId) ||
        !textAvailable(pending.channelId)) {
      return false;
    }
    return queueText(pending, retry: true);
  }
}
