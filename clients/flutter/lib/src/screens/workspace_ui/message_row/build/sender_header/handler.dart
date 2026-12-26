import '../../../native_bindings.dart';
import '../../../member_profile_trigger/component.dart';
import '../../../../../widgets/message_timestamp.dart';
import '../../lifecycle/context.dart';

extension MessageRowSenderHeaderRenderer on WorkspaceMessageRowContext {
  Row renderMessageRowSenderHeader(String authorName) => Row(
    children: [
      Flexible(
        child: MemberProfileTrigger(
          state: state,
          memberId: message.authorId,
          name: authorName,
          child: Text(
            authorName,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
      ),
      const SizedBox(width: 8),
      Flexible(child: MessageTimestamp(message.createdAt)),
      if (message.editedAt != null)
        const Flexible(
          child: Text(
            'изменено',
            style: TextStyle(color: GcColors.muted, fontSize: 12),
          ),
        ),
    ],
  );
}
