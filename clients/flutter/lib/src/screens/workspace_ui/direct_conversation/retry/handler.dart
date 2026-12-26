import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceDirectConversationStateWorkspaceRetryBinding
    on WorkspaceDirectConversationStateContext {
  @override
  Future<void> workspaceRetry(DirectChatMessage message) {
    return executeWorkspaceDirectConversationStateWorkspaceRetry(message);
  }
}

extension WorkspaceDirectConversationStateWorkspaceRetryAction
    on WorkspaceDirectConversationStateContext {
  Future<void> executeWorkspaceDirectConversationStateWorkspaceRetry(
    DirectChatMessage message,
  ) async {
    await widget.state.retryDirectSend(message.clientMessageId!);
  }
}
