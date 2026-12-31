import 'package:flutter/material.dart';

import '../features/session/authentication/password_policy.dart';

class _PasswordField {
  final controller = TextEditingController();
  final focus = FocusNode();
  bool revealed = false;
  String? error;

  void validate() => error = newPasswordError(controller.text);

  void reset() {
    controller.clear();
    revealed = false;
    error = null;
  }

  void dispose() {
    controller.dispose();
    focus.dispose();
  }
}

class PasswordEntries {
  final _current = _PasswordField();
  final _next = _PasswordField();

  String get current => _current.controller.text;
  String get next => _next.controller.text;
  bool get dirty => current.isNotEmpty || next.isNotEmpty;

  bool validate() {
    _current.validate();
    _next.validate();
    if (_current.error == null && _next.error == null) return true;
    final invalid = _current.error != null ? _current : _next;
    invalid.focus.requestFocus();
    return false;
  }

  void reset() {
    _current.reset();
    _next.reset();
  }

  void dispose() {
    _current.dispose();
    _next.dispose();
  }
}

class ProfilePasswordFields extends StatefulWidget {
  const ProfilePasswordFields({
    super.key,
    required this.fields,
    required this.busy,
    required this.onEdit,
    required this.onSubmit,
  });

  final PasswordEntries fields;
  final bool busy;
  final VoidCallback onEdit;
  final VoidCallback onSubmit;

  @override
  State<ProfilePasswordFields> createState() => _ProfilePasswordFieldsState();
}

class _ProfilePasswordFieldsState extends State<ProfilePasswordFields> {
  Widget _field(_PasswordField field, {required bool current}) {
    final action = field.revealed ? 'Скрыть' : 'Показать';
    return TextField(
      controller: field.controller,
      selectAllOnFocus: field.controller.text.isEmpty ? null : false,
      focusNode: field.focus,
      obscureText: !field.revealed,
      readOnly: widget.busy,
      keyboardType: TextInputType.visiblePassword,
      autocorrect: false,
      enableSuggestions: false,
      enableIMEPersonalizedLearning: false,
      autofillHints: [
        current ? AutofillHints.password : AutofillHints.newPassword,
      ],
      textInputAction: TextInputAction.done,
      onChanged: (_) {
        field.validate();
        widget.onEdit();
      },
      onSubmitted: (_) => widget.onSubmit(),
      decoration: InputDecoration(
        labelText: current ? 'Текущий пароль' : 'Новый пароль',
        errorText: field.error,
        errorMaxLines: 5,
        suffixIcon: IconButton(
          tooltip: current ? '$action текущий пароль' : '$action новый пароль',
          icon: const Icon(Icons.visibility_outlined),
          selectedIcon: const Icon(Icons.visibility_off_outlined),
          isSelected: field.revealed,
          onPressed: widget.busy
              ? null
              : () => setState(() => field.revealed = !field.revealed),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _field(widget.fields._current, current: true),
      const SizedBox(height: 16),
      _field(widget.fields._next, current: false),
    ],
  );
}
