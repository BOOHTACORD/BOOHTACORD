import 'package:flutter/material.dart';

import 'coordinator.dart';

Future<void> confirmDesktopRestart(
  BuildContext context,
  DesktopUpdateCoordinator desktop,
) async {
  final frozen = desktop.artifact;
  final allowed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      scrollable: true,
      title: const Text('Перезапустить приложение?'),
      content: const Text(
        'Перезапуск прервёт звонок, демонстрацию экрана и незавершённые передачи файлов. Черновики будут сохранены. Демонстрацию после запуска нужно включить заново.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: const Text('Продолжить работу'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, true),
          child: const Text('Перезапустить'),
        ),
      ],
    ),
  );
  if (allowed == true &&
      context.mounted &&
      identical(frozen, desktop.artifact)) {
    await desktop.restart();
  }
}
