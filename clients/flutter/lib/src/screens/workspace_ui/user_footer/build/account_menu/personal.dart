import '../../../../../app/workspace_access/panel_exit.dart';
import '../../../../../features/workspace/lifecycle/controller.dart';
import '../../../native_bindings.dart';

Future<void> openPersonalSettings(
  AppState state,
  String destination,
  VoidCallback? onNavigate,
) async {
  final panel = destination == 'audio'
      ? WorkspacePanel.audio
      : WorkspacePanel.profile;
  final section = ProfileSection.values
      .where((s) => s.name == destination)
      .firstOrNull;
  if (state.workspacePanel == panel &&
      (section == null || state.workspace.profileSection == section)) {
    onNavigate?.call();
    return;
  }
  await state.requestPanelExit(() {
    if (section != null) state.workspace.profileSection = section;
    if (state.workspacePanel != panel) {
      state.workspace.toggleWorkspacePanel(panel);
    } else {
      state.workspace.changed();
    }
    onNavigate?.call();
  });
}

class PersonalSettingsMenu extends StatefulWidget {
  const PersonalSettingsMenu({super.key, required this.state, this.onNavigate});
  final AppState state;
  final VoidCallback? onNavigate;

  @override
  State<PersonalSettingsMenu> createState() => _PersonalSettingsMenuState();
}

class _PersonalSettingsMenuState extends State<PersonalSettingsMenu> {
  static const items = <String, (IconData, String)>{
    'profile': (Icons.person_outline, 'Профиль'),
    'audio': (Icons.tune, 'Звук'),
    'notifications': (Icons.notifications_outlined, 'Уведомления'),
    'security': (Icons.lock_outline, 'Безопасность'),
    'about': (Icons.info_outline, 'О приложении'),
  };
  final _button = FocusNode(debugLabel: 'personal-settings-button');

  @override
  void dispose() {
    _button.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final workspace = widget.state.workspace;
    final active = workspace.lastSettingsAudio
        ? 'audio'
        : workspace.profileSection.name;
    return Focus(
      focusNode: _button,
      canRequestFocus: false,
      child: PopupMenuButton<String>(
        tooltip: 'Личные настройки',
        requestFocus: true,
        initialValue: active,
        onCanceled: () {
          _button.traversalDescendants.firstOrNull?.requestFocus();
        },
        onSelected: (value) {
          openPersonalSettings(widget.state, value, widget.onNavigate);
        },
        itemBuilder: (_) => [
          for (final entry in items.entries)
            PopupMenuItem(
              key: ValueKey('settings-item-${entry.key}'),
              value: entry.key,
              child: Semantics(
                selected: entry.key == active,
                child: Row(
                  children: [
                    Icon(entry.value.$1, size: 18),
                    const SizedBox(width: 10),
                    Expanded(child: Text(entry.value.$2)),
                    if (entry.key == active) const Icon(Icons.check, size: 18),
                  ],
                ),
              ),
            ),
        ],
        icon: const Icon(Icons.settings_outlined, size: 20),
      ),
    );
  }
}
