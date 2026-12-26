import '../lifecycle/controller.dart';

extension ConversationAcknowledgeMessageIds on ConversationController {
  void releasePendingDeliveries() {
    deliveryTails.clear();
    for (final release in releaseDeliveries.values) {
      release();
    }
    releaseDeliveries.clear();
  }

  void forgetSend(String id) {
    releaseDeliveries.remove(id)?.call();
    sendOrigins.remove(id);
    blockedSendRetries.remove(id);
    pendingTextSends.remove(id);
    pendingDirectSends.remove(id);
    directSendReceipts.remove(id);
  }

  void acknowledgeText(Iterable<ChatMessage> rows) {
    for (final row in rows) {
      final id = row.clientMessageId;
      final draft = pendingTextSends[id];
      if (id == null ||
          draft == null ||
          row.authorId != draft.authorId ||
          row.channelId != draft.channelId ||
          row.sendStatus != null) {
        continue;
      }
      sendObservation.accepted(id, row);
      forgetSend(id);
    }
  }

  void acknowledgeDirect(Iterable<DirectChatMessage> rows) {
    for (final row in rows) {
      final id = row.clientMessageId;
      final draft = pendingDirectSends[id];
      if (id == null ||
          draft == null ||
          row.authorId != draft.authorId ||
          row.directMessageId != draft.directMessageId ||
          row.sendStatus != null) {
        continue;
      }
      sendObservation.accepted(id, row);
      forgetSend(id);
    }
  }
}
