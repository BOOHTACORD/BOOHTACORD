import '../composer_actions/handler.dart';
import '../../../composer_keyboard_help/input.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension DirectConversationComposeTextRenderer
    on WorkspaceDirectConversationStateContext {
  CallbackShortcuts renderDirectConversationComposeText(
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
    actions: renderDirectConversationComposerActions(compactComposerActions),
    sendLabel: 'Отправить личное сообщение',
    send: workspaceSend,
    paste: workspacePasteFromClipboard,
  );
}
