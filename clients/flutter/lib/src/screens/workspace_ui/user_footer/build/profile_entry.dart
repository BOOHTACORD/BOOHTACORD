import '../../native_bindings.dart';
import '../../workspace_screen/near_voice/layout.dart';
import '../lifecycle/context.dart';
import 'account_menu/personal.dart';

extension FooterProfile on WorkspaceUserFooterContext {
  Widget profileEntry(BuildContext context) => InkWell(
    onTap: () {
      if (desktopShell(context)) {
        openPersonalSettings(state, 'profile', onNavigate);
        return;
      }
      state.toggleWorkspacePanel(WorkspacePanel.profile);
      onNavigate?.call();
    },
    borderRadius: BorderRadius.circular(6),
    child: Row(
      children: [
        AuthenticatedAvatar(
          state: state,
          name: state.profile?.displayName ?? 'Вы',
          avatarUrl: state.profile?.avatarUrl,
          radius: 18,
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                state.profile?.displayName ?? 'Профиль',
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (!compact)
                Text(
                  state.user!.isAdmin ? 'Администратор' : 'Участник',
                  style: const TextStyle(color: GcColors.muted, fontSize: 11),
                ),
            ],
          ),
        ),
      ],
    ),
  );
}
