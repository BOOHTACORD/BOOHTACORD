import '../native_bindings.dart';
import '../member_profile_popover/component.dart';
import 'commands.dart';

class ParticipantSurface extends StatelessWidget {
  const ParticipantSurface({
    super.key,
    required this.commands,
    required this.close,
    required this.source,
  });
  final ParticipantCommands commands;
  final VoidCallback close;
  final FocusNode source;

  KeyEventResult keys(FocusNode owner, KeyEvent event) {
    if (event is KeyUpEvent) return KeyEventResult.ignored;
    final key = event.logicalKey;
    if (key == LogicalKeyboardKey.escape) {
      close();
      if (source.context != null) source.requestFocus();
      return KeyEventResult.handled;
    }
    final nodes = owner.traversalDescendants.toList();
    final index = nodes.indexWhere((node) => node.hasPrimaryFocus);
    if (index < 0) return KeyEventResult.ignored;
    final next = switch (key) {
      LogicalKeyboardKey.tab =>
        index + (HardwareKeyboard.instance.isShiftPressed ? -1 : 1),
      LogicalKeyboardKey.arrowDown => (index + 1) % nodes.length,
      LogicalKeyboardKey.arrowUp => (index + nodes.length - 1) % nodes.length,
      LogicalKeyboardKey.home => 0,
      LogicalKeyboardKey.end => nodes.length - 1,
      _ => null,
    };
    if (next == null) return KeyEventResult.ignored;
    if (next < 0 || next >= nodes.length) {
      close();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (source.context == null) return;
        if (next < 0) {
          source.previousFocus();
        } else {
          source.nextFocus();
        }
      });
    } else {
      nodes[next].requestFocus();
      Scrollable.ensureVisible(nodes[next].context!, alignment: .5);
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    final state = commands.state;
    return ListenableBuilder(
      listenable: Listenable.merge([state, ?state.room]),
      builder: (context, _) {
        if (!commands.current) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (context.mounted) close();
          });
          return const SizedBox.shrink();
        }
        return Focus(
          canRequestFocus: false,
          onKeyEvent: keys,
          child: WorkspaceMemberProfilePopover(
            state: state,
            memberId: commands.target,
            actions: commands,
            width: 300,
            onClose: close,
            onOpenDirectMessage: (member) {
              if (!commands.current || member.id != commands.target) return;
              close();
              unawaited(
                state.createDirectConversation(
                  DirectCandidate(
                    id: member.id,
                    displayName: member.displayName,
                  ),
                ),
              );
            },
          ),
        );
      },
    );
  }
}
