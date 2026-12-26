import 'package:flutter/material.dart';

import '../app/workspace_access/panel_exit.dart';
import '../app_state.dart';
import '../features/admin/confirmation/dialog.dart';
import '../design/action_button.dart';

Future<void> requestLogout(BuildContext context, AppState state) async {
  final user = state.user?.accountId;
  final profile = state.profile?.accountId;
  if (user == null && profile == null) return;
  final ticket = state.session.scope.capture();
  bool current() =>
      context.mounted &&
      ticket.isActive &&
      state.user?.accountId == user &&
      state.profile?.accountId == profile &&
      !state.profileSaving &&
      !state.logoutBusy;
  await state.requestPanelExit(
    state.logout,
    targetAvailable: current,
    confirm: () async {
      final sharing =
          state.screenSharePhase == ScreenSharePhase.sharing ||
          state.screenSharePhase == ScreenSharePhase.starting;
      final confirmed = await showConfirmationDialog<bool>(
        context: context,
        cancelOn: state,
        shouldCancel: () => !current(),
        builder: (dialog) => AlertDialog(
          title: const Text('Подтвердите выход из аккаунта'),
          content: Text(
            'Голосовое подключение завершится, '
            '${sharing ? "демонстрация экрана остановится, " : ""}'
            'а личные данные исчезнут с этого экрана. Выйти из аккаунта?',
          ),
          actions: [
            ActionButton(
              autofocus: true,
              label: 'Отмена',
              variant: ActionButtonVariant.secondary,
              onPressed: () => Navigator.pop(dialog, false),
            ),
            ActionButton(
              label: 'Выйти',
              variant: ActionButtonVariant.destructive,
              onPressed: () => Navigator.pop(dialog, true),
            ),
          ],
        ),
      );
      return confirmed == true;
    },
  );
}
