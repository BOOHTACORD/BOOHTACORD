import '../../participant_actions/anchor.dart';
import '../../participant_actions/commands.dart';
import '../../workspace_screen/near_voice/layout.dart';
import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceMembersPanelStateWorkspaceMemberRowBinding
    on WorkspaceMembersPanelStateContext {
  @override
  Widget workspaceMemberRow(BuildContext context, GuildMember member) {
    return executeWorkspaceMembersPanelStateWorkspaceMemberRow(context, member);
  }
}

extension WorkspaceMembersPanelStateWorkspaceMemberRowAction
    on WorkspaceMembersPanelStateContext {
  Widget executeWorkspaceMembersPanelStateWorkspaceMemberRow(
    BuildContext context,
    GuildMember member,
  ) {
    final tile = workspaceMemberTile(
      context,
      member,
      state.memberPresence(member),
    );
    final trigger = Focus(
      focusNode: workspaceFocusFor(member.id),
      onKeyEvent: (node, event) {
        if (node.hasPrimaryFocus &&
            event is KeyDownEvent &&
            (event.logicalKey == LogicalKeyboardKey.enter ||
                event.logicalKey == LogicalKeyboardKey.space)) {
          workspaceShowMemberProfile(member);
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
      },
      child: tile,
    );
    return SizedBox(
      key: workspaceAnchorFor(member.id),
      child:
          desktopShell(context) &&
              participantTarget(state, member.id) &&
              state.user != null
          ? ParticipantAnchor(
              key: ValueKey(member.id),
              state: state,
              id: member.id,
              name: member.displayName,
              size: 40,
              profile: () => workspaceShowMemberProfile(member),
              child: trigger,
            )
          : trigger,
    );
  }
}
