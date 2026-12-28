import 'package:flutter/material.dart';

import '../../../theme.dart';

class WorkspaceNavigationTabs extends StatelessWidget {
  const WorkspaceNavigationTabs({
    super.key,
    required this.channelsSelected,
    required this.onChannels,
    required this.onDirectMessages,
  });

  final bool channelsSelected;
  final VoidCallback onChannels;
  final VoidCallback onDirectMessages;

  @override
  Widget build(BuildContext context) => Container(
    key: const ValueKey('navigation-tabs'),
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(
      color: GcColors.canvas,
      borderRadius: BorderRadius.circular(8),
    ),
    child: LayoutBuilder(
      builder: (context, bounds) {
        final channels = _NavigationTab(
          key: const ValueKey('navigation-tab-channels'),
          label: 'Каналы',
          selected: channelsSelected,
          onTap: onChannels,
        );
        final direct = _NavigationTab(
          label: 'Личные',
          selected: !channelsSelected,
          onTap: onDirectMessages,
        );
        const gap = 4.0;
        final width = (bounds.maxWidth - gap) / 2;
        if (channels.labelWidth(context) > width ||
            direct.labelWidth(context) > width) {
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              channels,
              const SizedBox(height: gap),
              direct,
            ],
          );
        }
        return Row(
          children: [
            Expanded(child: channels),
            const SizedBox(width: gap),
            Expanded(child: direct),
          ],
        );
      },
    ),
  );
}

class _NavigationTab extends StatelessWidget {
  const _NavigationTab({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  static const _style = TextStyle(fontSize: 14, fontWeight: FontWeight.w500);

  double labelWidth(BuildContext context) => TextPainter.computeWidth(
    text: TextSpan(
      text: label,
      style: DefaultTextStyle.of(context).style.merge(_style),
    ),
    textDirection: Directionality.of(context),
    textScaler: MediaQuery.textScalerOf(context),
    locale: Localizations.maybeLocaleOf(context),
  ).ceilToDouble();

  @override
  Widget build(BuildContext context) => Material(
    color: selected ? GcColors.raised : Colors.transparent,
    borderRadius: BorderRadius.circular(6),
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 32),
        child: Center(
          heightFactor: 1,
          child: Text(
            label,
            style: _style.copyWith(
              color: selected ? GcColors.text : GcColors.muted,
            ),
          ),
        ),
      ),
    ),
  );
}
