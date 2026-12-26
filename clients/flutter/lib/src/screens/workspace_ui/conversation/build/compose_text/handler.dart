import '../composer_actions/handler.dart';
import '../../../composer_keyboard_help/input.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension ConversationComposeTextRenderer on WorkspaceConversationStateContext {
  CallbackShortcuts renderConversationComposeText(
    bool compact,
    BorderRadius composerBorderRadius,
    bool compactComposerActions,
  ) => composeMessage(
    controller: workspaceController,
    focus: workspaceComposerFocus,
    compact: compact,
    composerBorderRadius: composerBorderRadius,
    pending: workspaceAttachmentsPending,
    hasFiles: workspaceAttachments.isNotEmpty,
    actions: renderConversationComposerActions(compactComposerActions),
    sendLabel: 'Отправить сообщение',
    send: workspaceSend,
    paste: workspacePasteFromClipboard,
  );
}
