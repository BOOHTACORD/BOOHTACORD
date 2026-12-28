import 'account_menu/handler.dart';
import 'account_menu/personal.dart';
import '../../workspace_screen/near_voice/layout.dart';
import '../../../request_logout.dart';
import '../../native_bindings.dart';

import '../lifecycle/context.dart';
import 'profile_entry.dart';
import '../handler_bindings.dart';

mixin WorkspaceUserFooterBuildBinding on WorkspaceUserFooterContext {
  @override
  Widget build(BuildContext context) {
    return executeWorkspaceUserFooterBuild(context);
  }
}

extension WorkspaceUserFooterBuildAction on WorkspaceUserFooterContext {
  Widget executeWorkspaceUserFooterBuild(
    BuildContext context,
  ) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: GcLayout.userFooterHeight),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (state.logoutError != null)
            Semantics(
              liveRegion: true,
              child: TextButton(
                onPressed: state.logoutBusy
                    ? null
                    : () => requestLogout(context, state),
                child: Text(
                  '${state.logoutError!} Голос и показ могли завершиться. Повторить выход',
                  style: const TextStyle(color: GcColors.dangerText),
                ),
              ),
            ),
          LayoutBuilder(
            builder: (context, constraints) {
              final profile = profileEntry(context);
              final actions = <Widget>[
                IconButton(
                  tooltip: 'Помощь и обратная связь',
                  constraints: const BoxConstraints(
                    minWidth: 44,
                    minHeight: 44,
                  ),
                  onPressed: state.supportOpening
                      ? null
                      : () async {
                          if (await state.openSupport() && context.mounted) {
                            onNavigate?.call();
                          }
                        },
                  icon: const Icon(
                    Icons.help_outline,
                    size: 20,
                    color: GcColors.muted,
                  ),
                ),
                if (desktopShell(context)) ...[
                  if (state.user?.isAdmin == true)
                    IconButton(
                      tooltip: 'Администрирование',
                      onPressed: () {
                        state.toggleWorkspacePanel(WorkspacePanel.admin);
                        onNavigate?.call();
                      },
                      icon: const Icon(
                        Icons.admin_panel_settings_outlined,
                        size: 20,
                      ),
                    ),
                  PersonalSettingsMenu(
                    key: ValueKey((
                      state.workspace.settingsSession,
                      state.user?.accountId,
                    )),
                    state: state,
                    onNavigate: onNavigate,
                  ),
                ] else
                  renderUserFooterAccountMenu(context),
              ];
              final scale = MediaQuery.textScalerOf(context).scale(11) / 11;
              if (desktopShell(context) &&
                  !compact &&
                  (scale > 1.2 ||
                      (state.user?.isAdmin == true &&
                          constraints.maxWidth < 280))) {
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    profile,
                    Wrap(alignment: WrapAlignment.center, children: actions),
                  ],
                );
              }
              return Row(
                children: [
                  Expanded(child: profile),
                  ...actions,
                ],
              );
            },
          ),
        ],
      ),
    ),
  );
}
