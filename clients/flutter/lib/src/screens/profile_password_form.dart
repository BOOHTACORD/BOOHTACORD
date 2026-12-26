import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../design/action_button.dart';
import '../features/profile/state/controller.dart';
import '../theme.dart';
import 'profile_password_field.dart';

class ProfilePasswordForm extends StatefulWidget {
  const ProfilePasswordForm({
    super.key,
    required this.owner,
    required this.onDirtyChanged,
  });

  final ProfileController owner;
  final ValueChanged<bool> onDirtyChanged;

  @override
  State<ProfilePasswordForm> createState() => _ProfilePasswordFormState();
}

class _ProfilePasswordFormState extends State<ProfilePasswordForm> {
  final _fields = PasswordEntries();
  String? _error;
  bool _saved = false;

  String get resultKey => _saved ? 'password-saved' : 'password-action-error';

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  void _clearResult() {
    _error = null;
    _saved = false;
  }

  Future<void> _submit() async {
    final owner = widget.owner;
    if (owner.profileSaving) return;
    final ticket = owner.scope.capture();
    final accountId = owner.profile?.accountId;
    bool active() =>
        mounted && ticket.isActive && owner.profile?.accountId == accountId;
    if (!active()) return;
    setState(_clearResult);
    if (!_fields.validate()) return;
    final saved = await owner.updatePassword(
      _fields.current,
      _fields.next,
      onFailure: (message) {
        if (active()) setState(() => _error = message);
      },
    );
    if (!active() || !saved) return;
    TextInput.finishAutofillContext();
    setState(() {
      _fields.reset();
      _saved = true;
    });
    widget.onDirtyChanged(false);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.owner,
    builder: (context, _) => AutofillGroup(
      onDisposeAction: AutofillContextAction.cancel,
      child: FocusTraversalGroup(
        policy: WidgetOrderTraversalPolicy(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ProfilePasswordFields(
              fields: _fields,
              busy: widget.owner.profileSaving,
              onEdit: () {
                widget.onDirtyChanged(_fields.dirty);
                setState(_clearResult);
              },
              onSubmit: _submit,
            ),
            const SizedBox(height: 8),
            const Text(
              'От 12 до 128 символов. Считаются кодовые точки Unicode.',
              style: TextStyle(color: GcColors.textSecondary),
            ),
            const SizedBox(height: 16),
            Align(
              alignment: Alignment.centerLeft,
              child: ActionButton(
                onPressed: _submit,
                loading: widget.owner.profileSaving,
                loadingLabel: 'Изменяем пароль…',
                label: 'Обновить пароль',
              ),
            ),
            if (_error != null || _saved)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    _error ?? 'Пароль изменён. Другие сессии завершены.',
                    key: ValueKey(resultKey),
                    style: TextStyle(
                      color: _saved ? GcColors.success : GcColors.dangerText,
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}
