import '../../../../features/conversation/lifecycle/controller.dart';
import '../../composer_keyboard_help/input.dart';
import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceDirectConversationStateWorkspaceSendBinding
    on WorkspaceDirectConversationStateContext {
  @override
  Future<void> workspaceSend() {
    return executeWorkspaceDirectConversationStateWorkspaceSend();
  }
}

extension WorkspaceDirectConversationStateWorkspaceSendAction
    on WorkspaceDirectConversationStateContext {
  Future<void> executeWorkspaceDirectConversationStateWorkspaceSend() async {
    if (!mounted || workspaceAdmitting) return;
    final value = workspaceController.value;
    if (!value.composing.isCollapsed) return;
    final reason = composerBlockReason(
      value,
      workspaceAttachmentsPending,
      workspaceAttachments.isNotEmpty,
    );
    if (reason != null) {
      showComposerReason(context, reason);
      return;
    }
    if (workspaceAttachmentComposerKey.currentState?.hasFailures == true) {
      showComposerReason(
        context,
        'Повторите загрузку или уберите незагруженные файлы',
      );
      return;
    }
    final destination = widget.conversation.id;
    final state = widget.state;
    bool ownsDraft() =>
        mounted &&
        widget.conversation.id == destination &&
        state.selectedDirectMessage?.id == destination &&
        workspaceDraftAccountId == state.user?.accountId &&
        workspaceDraftEpoch == ComposerDraftMemory.epoch;
    if (!ownsDraft()) {
      showComposerReason(
        context,
        'Беседа или аккаунт изменились. Проверьте получателя.',
      );
      return;
    }
    final body = value.text;
    final replyId = workspaceReplyTarget?.id;
    final mentionIds = workspaceMentionUserIds.toSet();
    final attachmentIds = workspaceAttachments.map((item) => item.id).toList();
    workspaceAdmitting = true;
    try {
      final completion = state.conversation.enqueueDirect(
        body,
        replyToId: replyId,
        mentionUserIds: mentionIds.toList(),
        attachments: workspaceAttachments,
      );
      if (!ownsDraft()) return;
      if (completion == null) {
        showComposerReason(
          context,
          'Отправка недоступна. Проверьте сеанс, беседу и вложения.',
        );
        return;
      }
      unawaited(completion);
      if (workspaceController.text != body ||
          workspaceReplyTarget?.id != replyId ||
          !setEquals(workspaceMentionUserIds, mentionIds) ||
          !listEquals(
            workspaceAttachments.map((item) => item.id).toList(),
            attachmentIds,
          )) {
        return;
      }
      workspaceAttachmentComposerKey.currentState?.draftAccepted();
      workspaceController.clear();
      workspaceMutateView(() {
        workspaceReplyTarget = null;
        workspacePendingReplyId = null;
        workspaceMentionUserIds.clear();
        workspaceAttachments = const [];
      });
      workspaceRememberDraft();
      workspaceComposerFocus.requestFocus();
    } finally {
      workspaceAdmitting = false;
    }
  }
}
