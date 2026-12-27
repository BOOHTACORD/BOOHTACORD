import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../action.dart';
import 'coordinator.dart';
import 'restart_consent.dart';
import 'update_presentation.dart';

class UpdateActions extends StatelessWidget {
  const UpdateActions({
    super.key,
    required this.info,
    required this.inSettings,
    required this.appBusy,
  });
  final UpdatePresentation info;
  final bool inSettings, appBusy;

  Future<void> _open(BuildContext context, {bool releases = false}) async {
    try {
      if (!releases) {
        await performUpdateAction(context, info.updates, appBusy: appBusy);
        return;
      }
      if (await launchUrl(
        Uri.parse('https://github.com/BOOHTACORD/BOOHTACORD/releases'),
        mode: LaunchMode.externalApplication,
      )) {
        return;
      }
    } catch (_) {
      // Only public instructions may be shown, never platform exceptions.
    }
    if (context.mounted) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          content: const Text('Не удалось открыть страницу обновления.'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Закрыть'),
            ),
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final desktop = info.desktop;
    final phase = info.phase;
    final retry =
        phase == DesktopUpdatePhase.failed ||
        phase == DesktopUpdatePhase.available;
    final target = info.updates.policy?.target;
    final install = desktop != null && target?.installArtifact != null;
    final offer = info.canOffer && (install || target?.actionUrl != null);
    return Wrap(
      spacing: 8,
      runSpacing: 4,
      children: [
        if (phase == DesktopUpdatePhase.downloading)
          TextButton(
            onPressed: desktop!.cancel,
            child: const Text('Приостановить'),
          )
        else if (phase == DesktopUpdatePhase.readyToRestart)
          FilledButton(
            onPressed: () => confirmDesktopRestart(context, desktop!),
            child: const Text('Перезапустить'),
          )
        else if (desktop?.working != true && !info.checking) ...[
          if (info.needsInstaller)
            TextButton(
              onPressed: () => _open(context, releases: true),
              child: const Text('Открыть официальные выпуски'),
            ),
          if (offer &&
              desktop?.failure != 'manual_recovery' &&
              desktop?.failure != 'installation_location')
            FilledButton(
              onPressed: () => _open(context),
              child: Text(retry ? 'Повторить' : info.offerLabel),
            )
          else if ((inSettings || retry) && !info.needsInstaller)
            OutlinedButton(
              onPressed: info.updates.manual,
              child: Text(
                info.checkFailed || retry
                    ? 'Повторить'
                    : 'Проверить обновления',
              ),
            ),
        ],
        if (!inSettings && desktop != null && !desktop.working)
          TextButton(onPressed: desktop.later, child: const Text('Позже')),
      ],
    );
  }
}
