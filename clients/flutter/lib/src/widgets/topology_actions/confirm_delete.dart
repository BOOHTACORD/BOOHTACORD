import 'package:flutter/material.dart';

import '../../app_state.dart';
import '../../features/admin/confirmation/dialog.dart';
import '../../models.dart';
import '../../design/action_button.dart';
import 'confirmed_target.dart';

Future<bool> confirmDeletion(
  BuildContext context,
  AppState state,
  Object target,
  int revision,
  bool Function() allowed,
) async {
  final channel = target is GuildChannel ? target : null;
  final category = target is ChannelCategory ? target : null;
  final name = channel?.name ?? category!.name;
  final verb = channel?.kind == ChannelKind.voice
      ? 'Закрыть'
      : channel != null
      ? 'Архивировать'
      : 'Удалить';

  return await showConfirmationDialog<bool>(
        context: context,
        cancelOn: Listenable.merge([state, state.permissions]),
        shouldCancel: () =>
            !allowed() ||
            !confirmedTopologyTargetIsCurrent(state.topology, target, revision),
        builder: (dialogContext) => AlertDialog(
          title: Text('$verb «$name»?'),
          content: Text(
            channel?.kind == ChannelKind.text
                ? 'Канал исчезнет из списка, история сообщений сохранится. Это действие нельзя отменить.'
                : channel != null
                ? 'Вход закроется, участники будут отключены после завершения закрытия.'
                : 'Пустой раздел исчезнет из списка. Каналов в нём нет.',
          ),
          actions: [
            ActionButton(
              autofocus: true,
              variant: ActionButtonVariant.secondary,
              onPressed: () => Navigator.pop(dialogContext, false),
              label: 'Отмена',
            ),
            ActionButton(
              variant: ActionButtonVariant.destructive,
              onPressed: () => Navigator.pop(dialogContext, true),
              label: verb,
            ),
          ],
        ),
      ) ??
      false;
}
