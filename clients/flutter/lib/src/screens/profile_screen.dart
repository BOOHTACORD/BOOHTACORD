import 'dart:async';
import 'dart:ui' show SemanticsRole;

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../app/workspace_access/panel_exit.dart';
import '../design/action_button.dart';
import 'request_logout.dart';
import 'workspace_ui/workspace_screen/near_voice/layout.dart';
import 'workspace_ui/navigation_density/preference.dart';
import 'profile_password_form.dart';
import '../features/admin/confirmation/dialog.dart';
import '../features/session/own_sessions/panel.dart';
import '../features/updates/status_card.dart';
import '../features/voice/join_sound/panel.dart';
import '../features/voice/sound_preferences/panel.dart';
import '../models.dart';
import '../app/notification_settings/panel.dart';
import '../theme.dart';
import '../widgets/authenticated_avatar.dart';
import '../widgets/profile_load_failure.dart';
import 'workspace_ui/profile_panel_toolbar/component.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.state,
    this.onBack,
    this.onClose,
    this.onToggleNavigation,
    this.drawerOpen = false,
  });
  final AppState state;
  final bool drawerOpen;
  final VoidCallback? onBack;
  final VoidCallback? onClose;
  final VoidCallback? onToggleNavigation;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _titleFocus = FocusNode(debugLabel: 'profile-screen-title');
  final _displayName = TextEditingController();
  bool _passwordDirty = false;
  late String? _profileAccountId;
  String? _status;
  String? _profileSaveStatus;
  late String _loadedName;
  late ProfileSection _selectedSection;

  @override
  void initState() {
    super.initState();
    widget.state.workspace.panelExit.register(this, _canLeave);
    _selectedSection = widget.state.workspace.profileSection;
    _profileAccountId = widget.state.profile?.accountId;
    _loadedName = widget.state.profile?.displayName ?? '';
    _displayName.text = _loadedName;
    _displayName.addListener(_onDisplayNameChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _titleFocus.requestFocus();
    });
  }

  void _onDisplayNameChanged() {
    if (!mounted) return;
    setState(() {
      _profileSaveStatus = null;
      if (_status == 'Имя профиля сохранено.') _status = null;
    });
  }

  @override
  void didUpdateWidget(covariant ProfileScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state != widget.state) {
      oldWidget.state.workspace.panelExit.unregister(this);
      widget.state.workspace.panelExit.register(this, _canLeave);
    }
    final nextSection = widget.state.workspace.profileSection;
    final switchedAccount =
        oldWidget.state != widget.state ||
        (_profileAccountId != null &&
            _profileAccountId != widget.state.profile?.accountId);
    if (switchedAccount || nextSection != _selectedSection) {
      _status = null;
      if (switchedAccount || desktopShell(context)) {
        _displayName.text = widget.state.profile?.displayName ?? '';
        _passwordDirty = false;
      }
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _titleFocus.requestFocus();
      });
    }
    _selectedSection = nextSection;
    if (oldWidget.state != widget.state ||
        _profileAccountId != widget.state.profile?.accountId ||
        _selectedSection != ProfileSection.security) {
      _passwordDirty = false;
      _profileAccountId = widget.state.profile?.accountId;
    }
    final value = widget.state.profile?.displayName ?? '';
    if (_displayName.text == _loadedName && value != _loadedName) {
      _displayName.text = value;
    }
    _loadedName = value;
  }

  @override
  void dispose() {
    widget.state.workspace.panelExit.unregister(this);
    _titleFocus.dispose();
    _displayName.removeListener(_onDisplayNameChanged);
    _displayName.dispose();
    super.dispose();
  }

  Future<void> _saveName() async {
    if (widget.state.profileSaving || !_displayNameChanged) return;
    final ticket = widget.state.session.scope.capture();
    setState(() {
      _status = null;
      _profileSaveStatus = 'Сохраняем имя профиля…';
    });
    final saved = await widget.state.saveDisplayName(_displayName.text);
    if (!mounted || !ticket.isActive) return;
    if (saved) {
      _loadedName = widget.state.profile?.displayName ?? '';
      setState(() => _profileSaveStatus = 'Имя профиля сохранено.');
    } else {
      setState(() => _profileSaveStatus = null);
    }
  }

  bool get _displayNameChanged =>
      _displayName.text != (widget.state.profile?.displayName ?? '');

  String get _displayNameSaveMessage => widget.state.profileSaving
      ? 'Сохраняем имя профиля…'
      : _displayNameChanged
      ? 'Есть несохранённые изменения'
      : _profileSaveStatus ?? 'Изменения не внесены';

  bool get _hasUnsavedSecurityChanges => _displayNameChanged || _passwordDirty;

  FutureOr<bool> _canLeave() {
    if (!mounted || widget.state.profileSaving) return false;
    if (!_hasUnsavedSecurityChanges) return true;
    final id = widget.state.profile?.accountId;
    if (id == null) return false;
    return _confirmLeavingUnsavedChanges(id);
  }

  Future<bool> _confirmLeavingUnsavedChanges(String accountId) async {
    final state = widget.state;
    final ticket = state.session.scope.capture();
    final userId = state.user?.accountId;
    bool stale() =>
        !mounted ||
        widget.state != state ||
        !ticket.isActive ||
        state.user?.accountId != userId ||
        state.profile?.accountId != accountId ||
        state.profileSaving;

    final confirmed = await showConfirmationDialog<bool>(
      context: context,
      cancelOn: widget.state,
      shouldCancel: stale,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Несохранённые изменения'),
        content: const Text(
          'Введённое имя или пароль ещё не сохранены. '
          'Если уйти, эти данные будут потеряны. Продолжить?',
        ),
        actions: [
          ActionButton(
            variant: ActionButtonVariant.secondary,
            label: 'Отмена',
            autofocus: true,
            onPressed: () => Navigator.pop(dialogContext, false),
          ),
          ActionButton(
            variant: ActionButtonVariant.destructive,
            label: 'Выйти без сохранения',
            onPressed: () => Navigator.pop(dialogContext, true),
          ),
        ],
      ),
    );
    return confirmed == true && !stale();
  }

  Future<void> _requestLeave(VoidCallback leave) =>
      widget.state.requestPanelExit(leave);

  Future<void> _selectAvatar() async {
    setState(() => _status = null);
    try {
      final file = await openFile(
        acceptedTypeGroups: [
          XTypeGroup(
            label: 'Изображения',
            extensions: ['png', 'jpg', 'jpeg'],
            mimeTypes: ['image/png', 'image/jpeg'],
          ),
        ],
      );
      if (file == null || !mounted) return;
      if (await file.length() > 2 * 1024 * 1024) {
        widget.state.reportError('Изображение должно быть не больше 2 МиБ.');
        return;
      }
      final bytes = await file.readAsBytes();
      final isPng =
          bytes.length >= 8 &&
          bytes[0] == 0x89 &&
          bytes[1] == 0x50 &&
          bytes[2] == 0x4e &&
          bytes[3] == 0x47 &&
          bytes[4] == 0x0d &&
          bytes[5] == 0x0a &&
          bytes[6] == 0x1a &&
          bytes[7] == 0x0a;
      final isJpeg =
          bytes.length >= 3 &&
          bytes[0] == 0xff &&
          bytes[1] == 0xd8 &&
          bytes[2] == 0xff;
      if (!isPng && !isJpeg) {
        widget.state.reportError('Выберите изображение PNG или JPEG.');
        return;
      }
      if (await widget.state.uploadAvatar(
        bytes,
        isPng ? 'image/png' : 'image/jpeg',
      )) {
        if (mounted) setState(() => _status = 'Аватар обновлён.');
      }
    } catch (_) {
      if (mounted) {
        widget.state.reportError('Не удалось прочитать изображение.');
      }
    }
  }

  Future<void> _removeAvatar() async {
    setState(() => _status = null);
    if (await widget.state.deleteAvatar()) {
      if (mounted) setState(() => _status = 'Аватар удалён.');
    }
  }

  void _selectSection(ProfileSection section) {
    if (_selectedSection == section) return;
    if (_passwordDirty || desktopShell(context) && _displayNameChanged) {
      unawaited(_requestLeave(() => _openSection(section)));
      return;
    }
    _openSection(section);
  }

  void _openSection(ProfileSection section) {
    if (desktopShell(context) && _displayNameChanged) {
      _displayName.text = widget.state.profile?.displayName ?? '';
    }
    setState(() {
      _passwordDirty = false;
      _selectedSection = section;
      widget.state.workspace.profileSection = section;
      _status = null;
    });
    widget.state.workspace.changed();
  }

  Widget _sectionTab(String label, ProfileSection section) {
    final selected = _selectedSection == section;
    return Semantics(
      key: ValueKey('profile-tab-${section.name}'),
      label: label,
      button: true,
      selected: selected,
      role: SemanticsRole.tab,
      onTap: () => _selectSection(section),
      child: ExcludeSemantics(
        child: InkWell(
          onTap: () => _selectSection(section),
          child: Container(
            constraints: const BoxConstraints(minHeight: 44),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: selected ? GcColors.accent : Colors.transparent,
                  width: 2,
                ),
              ),
            ),
            alignment: Alignment.center,
            child: Text(
              label,
              style: TextStyle(
                color: selected ? GcColors.text : GcColors.textSecondary,
                fontSize: 14,
                height: 20 / 14,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _sectionTabs() => DecoratedBox(
    decoration: const BoxDecoration(
      border: Border(bottom: BorderSide(color: GcColors.borderSubtle)),
    ),
    child: SingleChildScrollView(
      key: const ValueKey('profile-tabs-scroll'),
      scrollDirection: Axis.horizontal,
      child: Semantics(
        key: const ValueKey('profile-tabs-semantics'),
        container: true,
        explicitChildNodes: true,
        role: SemanticsRole.tabBar,
        label: 'Настройки аккаунта',
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            _sectionTab('Профиль', ProfileSection.profile),
            const SizedBox(width: 8),
            _sectionTab('Безопасность', ProfileSection.security),
            const SizedBox(width: 8),
            _sectionTab('Уведомления', ProfileSection.notifications),
            const SizedBox(width: 8),
            _sectionTab('О приложении', ProfileSection.about),
          ],
        ),
      ),
    ),
  );

  Widget _panel({required Widget child}) => Container(
    key: const ValueKey('profile-settings-panel'),
    padding: const EdgeInsets.all(24),
    decoration: BoxDecoration(
      color: GcColors.surface,
      border: Border.all(color: GcColors.borderSubtle),
      borderRadius: BorderRadius.circular(GcRadii.lg),
    ),
    child: child,
  );

  Widget _feedback() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (_status != null)
        Semantics(
          liveRegion: true,
          child: Text(
            _status!,
            style: const TextStyle(color: GcColors.success),
          ),
        ),
      if (widget.state.error != null)
        Semantics(
          liveRegion: true,
          child: Text(
            widget.state.error!,
            style: const TextStyle(color: GcColors.dangerText),
          ),
        ),
      if (widget.state.logoutError != null)
        Semantics(
          liveRegion: true,
          child: Text(
            widget.state.logoutError!,
            style: const TextStyle(color: GcColors.dangerText),
          ),
        ),
    ],
  );

  Widget _profileSection(OwnProfile profile) => _panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            AuthenticatedAvatar(
              state: widget.state,
              name: profile.displayName,
              avatarUrl: profile.avatarUrl,
              radius: 36,
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    profile.displayName,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '@${profile.login} · ${profile.role == 'ADMINISTRATOR' ? 'Администратор' : 'Участник'}',
                    style: const TextStyle(
                      color: GcColors.textSecondary,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ActionButton(
                        variant: ActionButtonVariant.secondary,
                        onPressed: widget.state.profileSaving
                            ? null
                            : _selectAvatar,
                        label: 'Изменить аватар',
                      ),
                      if (profile.avatarUrl != null)
                        ActionButton(
                          variant: ActionButtonVariant.destructive,
                          onPressed: widget.state.profileSaving
                              ? null
                              : _removeAvatar,
                          label: 'Удалить',
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 24),
        ConstrainedBox(
          key: const ValueKey('profile-name-form-width'),
          constraints: const BoxConstraints(maxWidth: 480),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _displayName,
                // On Windows a dialog returning focus would select the
                // entire draft, so typing would overwrite the user's edit.
                selectAllOnFocus: _displayNameChanged ? false : null,
                decoration: const InputDecoration(
                  labelText: 'Отображаемое имя',
                  helperText: 'Так вас видят другие участники гильдии.',
                ),
              ),
              const SizedBox(height: 16),
              TextFormField(
                initialValue: profile.login,
                readOnly: true,
                decoration: const InputDecoration(
                  labelText: 'Логин',
                  helperText: 'Используется для входа.',
                ),
              ),
              const SizedBox(height: 20),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: ActionButton(
                      onPressed: _displayNameChanged ? _saveName : null,
                      loading: widget.state.profileSaving,
                      loadingLabel: 'Сохраняем имя профиля…',
                      label: widget.state.profileSaving
                          ? 'Сохраняем…'
                          : 'Сохранить профиль',
                    ),
                  ),
                  const SizedBox(height: 8),
                  Semantics(
                    liveRegion: !widget.state.profileSaving,
                    child: Text(
                      _displayNameSaveMessage,
                      key: const ValueKey('profile-save-status'),
                      style: const TextStyle(color: GcColors.textSecondary),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        _feedback(),
        const SizedBox(height: 24),
        if (desktopShell(context))
          NavigationDensityPreference(state: widget.state),
        if (!desktopShell(context) && widget.state.voice.sounds.active)
          JoinSoundPanel(
            key: ValueKey(profile.accountId),
            runtime: widget.state.voice.sounds,
          ),
      ],
    ),
  );

  Widget _securitySection(OwnProfile profile) => _panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Изменить пароль',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 16),
        ProfilePasswordForm(
          key: ValueKey((widget.state, profile.accountId)),
          owner: widget.state.profileOwner,
          onDirtyChanged: (dirty) => _passwordDirty = dirty,
        ),
        const SizedBox(height: 32),
        const Divider(height: 1, color: GcColors.border),
        const SizedBox(height: 32),
        const Text(
          'Выход из аккаунта',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 12),
        const Text(
          'Голосовое подключение завершится, а личные данные исчезнут с этого экрана.',
          style: TextStyle(color: GcColors.textSecondary),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: ActionButton(
            variant: ActionButtonVariant.destructive,
            label: widget.state.logoutBusy ? 'Выходим…' : 'Выйти из аккаунта',
            loading: widget.state.logoutBusy,
            onPressed: widget.state.profileSaving
                ? null
                : () => requestLogout(context, widget.state),
          ),
        ),
        const SizedBox(height: 24),
        OwnSessionsPanel(api: widget.state.api, accountId: profile.accountId),
        const SizedBox(height: 20),
        _feedback(),
      ],
    ),
  );

  Widget _notificationsSection() => _panel(
    child: Column(
      children: [
        NotificationSettingsPanel(state: widget.state),
        VoiceSoundSettingsPanel(runtime: widget.state.voice.sounds),
        if (desktopShell(context) && widget.state.voice.sounds.active)
          JoinSoundPanel(
            key: ValueKey(widget.state.profile?.accountId),
            runtime: widget.state.voice.sounds,
          ),
      ],
    ),
  );

  Widget _aboutSection() => _panel(child: const ClientUpdateStatusCard());

  Widget _selectedContent(OwnProfile? profile) {
    final error = widget.state.profileLoadError;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.state.profileLoading)
          Semantics(liveRegion: true, child: const Text('Загружаем профиль…'))
        else if (error != null)
          ProfileLoadFailure(
            message: error,
            stale: profile != null,
            retry: () {
              if (!widget.state.profileLoading) widget.state.refreshProfile();
            },
          ),
        if (profile != null)
          KeyedSubtree(
            key: ValueKey(profile.accountId),
            child: _profileContent(profile),
          )
        else if (_selectedSection == ProfileSection.about)
          _aboutSection()
        else if (_selectedSection == ProfileSection.notifications &&
            widget.state.user != null)
          _notificationsSection(),
      ],
    );
  }

  Widget _profileContent(OwnProfile profile) {
    return switch (_selectedSection) {
      ProfileSection.profile => _profileSection(profile),
      ProfileSection.security => _securitySection(profile),
      ProfileSection.notifications => _notificationsSection(),
      ProfileSection.about => _aboutSection(),
    };
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.state.profile;
    final content = ColoredBox(
      color: GcColors.content,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth <= 720;
          final inset = compact ? 16.0 : 24.0;
          final contentWidth = (constraints.maxWidth - inset * 2)
              .clamp(0.0, 720.0)
              .toDouble();
          return ListView(
            key: PageStorageKey((
              widget.state.workspace.settingsSession,
              widget.state.user?.accountId,
              _selectedSection,
            )),
            padding: EdgeInsets.all(inset),
            children: [
              Center(
                child: SizedBox(
                  key: const ValueKey('profile-settings-content'),
                  width: contentWidth,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Focus(
                        key: const ValueKey('profile-screen-title-focus'),
                        focusNode: _titleFocus,
                        child: Semantics(
                          header: true,
                          child: Text(
                            'Настройки',
                            style: TextStyle(
                              fontSize: compact
                                  ? GcTypography.pageCompact
                                  : GcTypography.page,
                              height: compact
                                  ? GcTypography.pageCompactLine /
                                        GcTypography.pageCompact
                                  : GcTypography.pageLine / GcTypography.page,
                              fontWeight: GcTypography.bold,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Ваш профиль и параметры приложения.',
                        style: TextStyle(color: GcColors.textSecondary),
                      ),
                      const SizedBox(height: 24),
                      // Keep the focused editor available to restore after a
                      // cancelled section switch on desktop.
                      TextFieldTapRegion(
                        enabled: desktopShell(context),
                        child: _sectionTabs(),
                      ),
                      const SizedBox(height: 24),
                      _selectedContent(profile),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
    final onClose = widget.onClose;
    if (onClose == null) return content;
    return PopScope<Object?>(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !widget.drawerOpen) {
          _requestLeave(widget.onBack ?? onClose);
        }
      },
      child: Column(
        children: [
          TextFieldTapRegion(
            enabled: desktopShell(context),
            child: WorkspaceProfilePanelToolbar(
              onToggleNavigation: widget.onToggleNavigation,
              onBack: widget.onBack == null
                  ? null
                  : () => _requestLeave(widget.onBack!),
              onClose: () => _requestLeave(onClose),
            ),
          ),
          Expanded(child: content),
        ],
      ),
    );
  }
}
