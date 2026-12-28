import '../participant_actions/anchor.dart';
import '../participant_actions/commands.dart';
import '../workspace_screen/near_voice/layout.dart';
import '../native_bindings.dart';
import '../members_panel/profile_overlay.dart';

class MemberProfileTrigger extends StatelessWidget {
  const MemberProfileTrigger({
    super.key,
    required this.state,
    required this.memberId,
    required this.name,
    required this.child,
    this.navigation = false,
    this.actionSize = 40,
  });
  final AppState state;
  final String? memberId;
  final String name;
  final Widget child;
  final bool navigation;
  final double actionSize;

  @override
  Widget build(BuildContext context) {
    final id = memberId;
    if (id == null || !participantTarget(state, id)) return child;
    return Builder(
      builder: (anchorContext) {
        void open() => openMemberProfileOverlay(
          context: anchorContext,
          state: state,
          memberId: id,
          anchor: () {
            final box = anchorContext.findRenderObject();
            if (box is RenderBox && box.attached) {
              return box.localToGlobal(Offset.zero) & box.size;
            }
            return Rect.zero;
          },
          onContext: (_) {},
        );
        final profile = Semantics(
          button: true,
          label: 'Открыть профиль: $name',
          child: InkWell(
            key: ValueKey('member-profile-trigger:$id'),
            onTap: open,
            child: child,
          ),
        );
        if (!desktopShell(context) || state.user == null) return profile;
        return ParticipantAnchor(
          key: ValueKey(id),
          state: state,
          id: id,
          name: name,
          size: actionSize,
          profile: open,
          child: navigation ? Tooltip(message: name, child: profile) : profile,
        );
      },
    );
  }
}
