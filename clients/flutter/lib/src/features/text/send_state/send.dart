import '../../conversation/lifecycle/controller.dart';
import 'delivery.dart';

extension ConversationSend on ConversationController {
  Future<bool> send(
    String body, {
    String? replyToId,
    List<String> mentionUserIds = const [],
    List<MessageAttachment> attachments = const [],
  }) =>
      enqueueText(
        body,
        replyToId: replyToId,
        mentionUserIds: mentionUserIds,
        attachments: attachments,
      ) ??
      Future.value(false);

  /// Null means local rejection. The returned future tracks server completion.
  Future<bool>? enqueueText(
    String body, {
    String? replyToId,
    List<String> mentionUserIds = const [],
    List<MessageAttachment> attachments = const [],
  }) {
    final channel = selectedChannel;
    final owner = user?.accountId ?? '';
    final trimmed = body.trim();
    if (channel == null ||
        channel.id.isEmpty ||
        channel.kind != ChannelKind.text ||
        !textAvailable(channel.id) ||
        !canSend(owner, trimmed, attachments)) {
      return null;
    }
    final id = uuid.v4();
    final draft = ChatMessage(
      id: 'optimistic:$id',
      channelId: channel.id,
      authorId: owner,
      body: trimmed,
      createdAt: DateTime.now(),
      deleted: false,
      revision: 0,
      clientMessageId: id,
      replyToId: replyToId,
      mentionUserIds: List.unmodifiable(mentionUserIds.take(100).toSet()),
      attachments: List.unmodifiable(attachments),
    );
    return queueText(draft, retry: false);
  }

  Future<bool> queueText(ChatMessage draft, {required bool retry}) {
    final destination = draft.channelId;
    final id = draft.clientMessageId!;
    return scheduleDelivery<ChatMessage>(
      destination: 'text:$destination',
      id: id,
      owner: draft.authorId,
      pending: pendingTextSends,
      snapshot: draft.withSendStatus,
      available: () => textAvailable(destination),
      visible: () => selectedChannel?.id == destination,
      refresh: () => messages = withPendingText(destination, messages),
      sameDestination: (row) => row.channelId == destination,
      deliver: (active) => deliverText(draft, retry, active),
      confirm: (message) {
        final current = messages
            .where((row) => row.id == message.id && row.sendStatus == null)
            .firstOrNull;
        final newest =
            current != null &&
                (current.deleted || current.revision > message.revision)
            ? current
            : message;
        // Replace the optimistic slot. A delayed HTTP timestamp must not
        // move the bubble past later drafts or resurrect a deleted row.
        final rows = messages
            .where(
              (row) =>
                  row.id != message.id &&
                  (row.clientMessageId != id || row.authorId != draft.authorId),
            )
            .toList();
        final index = messages.indexWhere(
          (row) => row.id == draft.id || row.id == message.id,
        );
        rows.insert(
          index < 0 ? rows.length : index.clamp(0, rows.length),
          newest,
        );
        messages = rows;
      },
    );
  }
}
