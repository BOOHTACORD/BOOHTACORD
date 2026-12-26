import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../capabilities/preflight.dart';
import '../select_source/grid.dart';
import '../select_source/inventory.dart';
import 'source_tabs.dart';

class DesktopSetupContent extends StatelessWidget {
  const DesktopSetupContent({
    super.key,
    required this.inventory,
    required this.capability,
    required this.audio,
    required this.onAudioChanged,
    required this.picker,
  });

  final SourceInventory inventory;
  final ScreenPreflight capability;
  final bool audio;
  final ValueChanged<bool> onAudioChanged;
  final Widget picker;

  @override
  Widget build(BuildContext context) {
    final tabs = SourceTabs(inventory: inventory);
    final settings = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (capability.captureAudioConfigured)
          SwitchListTile.adaptive(
            key: const ValueKey('capture-screen-audio'),
            contentPadding: const EdgeInsets.symmetric(horizontal: 20),
            value: audio,
            onChanged: onAudioChanged,
            title: const Text('Запросить звук источника'),
            subtitle: Text(switch (defaultTargetPlatform) {
              TargetPlatform.windows =>
                'Звук зависит от источника и разрешений Windows.',
              TargetPlatform.macOS =>
                'Нужны macOS 13+ и разрешение на запись экрана.',
              _ => capability.audioLabel,
            }),
          )
        else ...[
          Text(capability.videoLabel),
          Text(capability.audioLabel),
        ],
        picker,
      ],
    );
    return LayoutBuilder(
      builder: (context, bounds) {
        if (bounds.maxWidth < 600 || bounds.maxHeight < 315) {
          return SingleChildScrollView(
            child: Column(
              children: [
                tabs,
                SourceGrid(inventory: inventory, shrinkWrap: true),
                settings,
              ],
            ),
          );
        }
        return Column(
          children: [
            tabs,
            Expanded(
              child: LayoutBuilder(
                builder: (context, area) {
                  return SingleChildScrollView(
                    key: ValueKey(inventory.type),
                    primary: false,
                    child: SourceGrid(
                      inventory: inventory,
                      shrinkWrap: true,
                      viewportHeight: area.maxHeight,
                    ),
                  );
                },
              ),
            ),
            ConstrainedBox(
              constraints: BoxConstraints(maxHeight: bounds.maxHeight - 170),
              child: SingleChildScrollView(primary: false, child: settings),
            ),
          ],
        );
      },
    );
  }
}
