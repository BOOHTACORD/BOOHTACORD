import '../../conversation/lifecycle/controller.dart';
import 'delivery.dart';

extension ConversationSendDirect on ConversationController {
  Future<bool> sendDirect(
    String body, {
    String? replyToId,
    List<String> mentionUserIds = const [],
    List<MessageAttachment> attachments = const [],
  }) =>
      enqueueDirect(
        body,
        replyToId: replyToId,
        mentionUserIds: mentionUserIds,
        attachments: attachments,
      ) ??
      Future.value(false);

  /// Null means local rejection. The returned future tracks server completion.
  Future<bool>? enqueueDirect(
    String body, {
    String? replyToId,
    List<String> mentionUserIds = const [],
    List<MessageAttachment> attachments = const [],
  }) {
    final channel = selectedDirectMessage;
    final owner = user?.accountId ?? '';
    final trimmed = body.trim();
    if (channel == null ||
        channel.id.isEmpty ||
        channel.participantId.isEmpty ||
        channel.participantId == owner ||
        !canSend(owner, trimmed, attachments)) {
      return null;
    }
    final id = uuid.v4();
    final draft = DirectChatMessage(
      id: 'optimistic:$id',
      directMessageId: channel.id,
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
    return queueDirect(draft, retry: false);
  }

  Future<bool> queueDirect(DirectChatMessage draft, {required bool retry}) {
    final destination = draft.directMessageId;
    final id = draft.clientMessageId!;
    return scheduleDelivery<DirectChatMessage>(
      destination: 'direct:$destination',
      id: id,
      owner: draft.authorId,
      pending: pendingDirectSends,
      snapshot: draft.withSendStatus,
      available: () => true,
      visible: () => selectedDirectMessage?.id == destination,
      refresh: () => directMessageHistory = withPendingDirect(
        destination,
        directMessageHistory,
      ),
      sameDestination: (row) => row.directMessageId == destination,
      deliver: (active) => deliverDirect(draft, retry, active),
      confirm: (message) {
        final current = directMessageHistory
            .where((row) => row.id == message.id && row.sendStatus == null)
            .firstOrNull;
        final newest =
            current != null &&
                (current.deleted || current.revision > message.revision)
            ? current
            : message;
        // Replace the optimistic slot. A delayed HTTP timestamp must not
        // move the bubble past later drafts or resurrect a deleted row.
        final rows = directMessageHistory
            .where(
              (row) =>
                  row.id != message.id &&
                  (row.clientMessageId != id || row.authorId != draft.authorId),
            )
            .toList();
        final index = directMessageHistory.indexWhere(
          (row) => row.id == draft.id || row.id == message.id,
        );
        rows.insert(
          index < 0 ? rows.length : index.clamp(0, rows.length),
          newest,
        );
        directMessageHistory = rows;
      },
    );
  }
}
