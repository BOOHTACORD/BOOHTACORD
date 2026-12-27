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
    if (id == null ||
        !RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
          caseSensitive: false,
        ).hasMatch(id) ||
        id == state.user?.accountId) {
      return child;
    }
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
            onSecondaryTap: navigation ? open : null,
            child: child,
          ),
        );
        if (!navigation) return profile;
        // The existing popover owns the allowed DM and moderation actions.
        return CallbackShortcuts(
          bindings: {
            const SingleActivator(LogicalKeyboardKey.contextMenu): open,
            const SingleActivator(LogicalKeyboardKey.f10, shift: true): open,
          },
          child: Row(
            children: [
              Expanded(
                child: Tooltip(message: name, child: profile),
              ),
              SizedBox.square(
                dimension: actionSize,
                child: IconButton(
                  key: ValueKey('member-actions:$id'),
                  tooltip: 'Действия участника: $name',
                  onPressed: open,
                  padding: EdgeInsets.zero,
                  icon: const Icon(Icons.more_horiz, size: 18),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
