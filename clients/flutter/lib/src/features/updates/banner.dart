import 'package:flutter/material.dart';

import '../../theme.dart';
import 'action.dart';
import 'controller.dart';
import 'desktop/panel.dart';
import 'desktop/coordinator.dart';
import 'desktop/update_presentation.dart';

class ClientUpdateBanner extends StatelessWidget {
  const ClientUpdateBanner({
    super.key,
    required this.updates,
    required this.appBusy,
  });
  final UpdateController updates;
  final bool appBusy;

  void _details(BuildContext context) {
    final target = updates.policy?.target;
    showModalBottomSheet<void>(
      context: context,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Что нового',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              Text(target?.summary ?? 'Доступна новая версия BOOHTACORD.'),
              if (target?.version != null) ...[
                const SizedBox(height: 8),
                Text(
                  'Версия ${target!.version}',
                  style: const TextStyle(color: GcColors.textSecondary),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const linkStyle = TextStyle(
      color: Colors.white,
      decoration: TextDecoration.none,
    );
    final desktop = updates.desktop;
    if (desktop != null && desktop.phase != DesktopUpdatePhase.idle) {
      return DesktopUpdatePanel(updates: updates, appBusy: appBusy);
    }
    if (!updates.visible) return const SizedBox.shrink();
    final info = UpdatePresentation(updates);
    final stale = desktop != null && info.checkFailed;
    final checking = desktop != null && info.checking;
    final summary = checking
        ? info.stage
        : stale
        ? '${info.stage} · данные устарели'
        : updates.policy?.target?.summary ?? 'Доступно обновление BOOHTACORD.';
    return Material(
      type: MaterialType.transparency,
      child: Semantics(
        liveRegion: true,
        child: Container(
          key: const ValueKey('client-update-banner'),
          width: double.infinity,
          color: const Color(0xff173b63),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              SizedBox(
                width: 340,
                child: Text(
                  summary,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: linkStyle.copyWith(fontWeight: FontWeight.w600),
                ),
              ),
              if (!checking)
                FilledButton(
                  onPressed: stale
                      ? updates.manual
                      : () => performUpdateAction(
                          context,
                          updates,
                          appBusy: appBusy,
                        ),
                  child: Text(stale ? 'Повторить' : info.offerLabel),
                ),
              TextButton(
                onPressed: () => _details(context),
                child: const Text('Что нового', style: linkStyle),
              ),
              TextButton(
                onPressed: updates.later,
                child: const Text('Позже', style: linkStyle),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
