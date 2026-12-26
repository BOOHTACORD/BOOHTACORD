import '../../../native_bindings.dart';
import '../../../text_pins/component.dart';
import '../../lifecycle/context.dart';

extension TextPinsRenderer on WorkspaceWorkspaceSearchPanelStateContext {
  Widget renderTextPinsPanel(String channel) => TextPinsPanel(
    transport: state.api.transport,
    channel: channel,
    onOpen: (pin) {
      state.openSearchContext(
        SearchMessage(
          id: pin.messageId,
          kind: SearchMessageKind.channel,
          conversationId: channel,
          authorId: pin.authorId,
          body: pin.preview,
          createdAt: pin.createdAt,
          revision: 1,
        ),
        heading: 'Закреплённое сообщение',
      );
    },
  );
}
