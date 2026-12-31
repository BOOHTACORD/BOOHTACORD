import '../../conversation/lifecycle/controller.dart';

extension ConversationWithPendingText on ConversationController {
  // A local status change is not a history reload. Re-sorting here would
  // move a failed draft below newer confirmations on every receipt lookup.
  void refreshTextSend(ChatMessage draft) {
    final pending = pendingTextSends[draft.clientMessageId];
    if (pending == null || selectedChannel?.id != draft.channelId) return;
    final index = messages.indexWhere(
      (row) =>
          row.clientMessageId == draft.clientMessageId &&
          row.authorId == draft.authorId,
    );
    if (index < 0) {
      messages = [...messages, pending];
    } else if (messages[index].sendStatus != null) {
      messages = [...messages]..[index] = pending;
    }
  }

  List<ChatMessage> withPendingText(
    String channelId,
    Iterable<ChatMessage> history,
  ) {
    final confirmed = history
        .where((message) => message.sendStatus == null)
        .toList();
    final confirmedIds = confirmed
        .map((message) => (message.authorId, message.clientMessageId))
        .toSet();
    confirmed.sort((a, b) {
      final byCreatedAt = a.createdAt.compareTo(b.createdAt);
      return byCreatedAt != 0 ? byCreatedAt : a.id.compareTo(b.id);
    });
    // Map iteration preserves admission order, including identical timestamps.
    return [
      ...confirmed,
      ...pendingTextSends.values.where(
        (message) =>
            message.channelId == channelId &&
            !confirmedIds.contains((message.authorId, message.clientMessageId)),
      ),
    ];
  }
}
