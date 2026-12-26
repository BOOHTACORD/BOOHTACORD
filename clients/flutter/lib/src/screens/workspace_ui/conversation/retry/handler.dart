import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceConversationStateWorkspaceRetryBinding
    on WorkspaceConversationStateContext {
  @override
  Future<void> workspaceRetry(ChatMessage message) {
    return executeWorkspaceConversationStateWorkspaceRetry(message);
  }
}

extension WorkspaceConversationStateWorkspaceRetryAction
    on WorkspaceConversationStateContext {
  Future<void> executeWorkspaceConversationStateWorkspaceRetry(
    ChatMessage message,
  ) async {
    await widget.state.retryTextSend(message.clientMessageId!);
  }
}
