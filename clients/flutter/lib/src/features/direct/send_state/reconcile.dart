import '../../conversation/lifecycle/controller.dart';

extension ConversationWithPendingDirect on ConversationController {
  List<DirectChatMessage> withPendingDirect(
    String conversationId,
    Iterable<DirectChatMessage> history,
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
      ...pendingDirectSends.values.where(
        (message) =>
            message.directMessageId == conversationId &&
            !confirmedIds.contains((message.authorId, message.clientMessageId)),
      ),
    ];
  }
}
