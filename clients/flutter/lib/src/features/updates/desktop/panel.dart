import 'package:flutter/material.dart';

import '../controller.dart';
import 'coordinator.dart';
import 'update_actions.dart';
import 'update_details.dart';
import 'update_format.dart';
import 'update_presentation.dart';

class DesktopUpdatePanel extends StatelessWidget {
  const DesktopUpdatePanel({
    super.key,
    required this.updates,
    required this.appBusy,
    this.inSettings = false,
  });
  final UpdateController updates;
  final bool appBusy, inSettings;

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: updates,
    builder: (context, _) {
      final info = UpdatePresentation(updates);
      final desktop = updates.desktop;
      if (!inSettings &&
          (info.phase == DesktopUpdatePhase.idle ||
              desktop?.bannerVisible != true)) {
        return const SizedBox.shrink();
      }
      final checked = info.checked;
      return Material(
        type: MaterialType.transparency,
        child: Container(
          key: const ValueKey('desktop-update-transaction'),
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          color: inSettings ? Colors.transparent : const Color(0xff173b63),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (inSettings) ...[
                Text(
                  info.installed,
                  key: const ValueKey('app-version-label'),
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 8),
              ],
              Semantics(
                liveRegion: true,
                child: Text(
                  info.stage,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              if (info.phase == DesktopUpdatePhase.downloading &&
                  desktop != null)
                _DownloadProgress(
                  received: desktop.received,
                  total: desktop.total,
                )
              else if (desktop?.working == true ||
                  (info.phase == DesktopUpdatePhase.idle && info.checking))
                const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: LinearProgressIndicator(),
                ),
              if (inSettings) ...[
                const SizedBox(height: 6),
                if (checked != null && updates.stale)
                  Text(
                    'При последней проверке: ${info.comparison} · данные устарели',
                  ),
                Text(
                  checked == null
                      ? 'Успешных проверок пока нет'
                      : 'Последняя успешная проверка: ${checkedTime(checked)}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
              const SizedBox(height: 8),
              UpdateActions(
                info: info,
                inSettings: inSettings,
                appBusy: appBusy,
              ),
              if (inSettings) UpdateDetails(info: info),
            ],
          ),
        ),
      );
    },
  );
}

class _DownloadProgress extends StatelessWidget {
  const _DownloadProgress({required this.received, required this.total});
  final int received, total;

  @override
  Widget build(BuildContext context) {
    final display = downloadDisplay(received, total);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        ExcludeSemantics(
          child: LinearProgressIndicator(value: display.progress),
        ),
        Text(display.label),
      ],
    );
  }
}
