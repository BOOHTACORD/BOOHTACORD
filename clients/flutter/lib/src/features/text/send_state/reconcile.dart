import '../../conversation/lifecycle/controller.dart';

extension ConversationWithPendingText on ConversationController {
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
