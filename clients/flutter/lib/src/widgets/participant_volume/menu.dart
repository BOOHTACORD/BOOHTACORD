import 'package:flutter/material.dart';

import 'slider.dart';
import 'personal.dart';

class ParticipantVolumeMenu extends StatefulWidget {
  const ParticipantVolumeMenu({
    super.key,
    required this.name,
    required this.volume,
    required this.onChanged,
    required this.onChangeEnd,
    this.warning,
    this.restoreLevel,
  });
  final String name;
  final String? warning;
  final int volume;
  final int? restoreLevel;
  final ValueChanged<int> onChanged;
  final VoidCallback onChangeEnd;
  @override
  State<ParticipantVolumeMenu> createState() => _ParticipantVolumeMenuState();
}

class _ParticipantVolumeMenuState extends State<ParticipantVolumeMenu> {
  final trigger = FocusNode();

  @override
  void dispose() {
    trigger.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MenuAnchor(
    childFocusNode: trigger,
    onClose: trigger.requestFocus,
    menuChildren: [
      SizedBox(
        width: widget.restoreLevel == null ? 240 : 320,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.restoreLevel case final level?)
                PersonalVolume(
                  name: widget.name,
                  volume: widget.volume,
                  restoreLevel: level,
                  onChanged: widget.onChanged,
                  onChangeEnd: widget.onChangeEnd,
                  autofocus: true,
                )
              else
                ParticipantVolumeSlider(
                  name: widget.name,
                  volume: widget.volume,
                  onChanged: widget.onChanged,
                  onChangeEnd: widget.onChangeEnd,
                  autofocus: true,
                ),
              if (widget.warning case final warning?)
                Semantics(liveRegion: true, child: Text(warning)),
            ],
          ),
        ),
      ),
    ],
    builder: (context, controller, child) => IconButton(
      focusNode: trigger,
      tooltip: 'Настройки громкости ${widget.name}',
      onPressed: controller.isOpen ? controller.close : controller.open,
      icon: const Icon(Icons.more_horiz, size: 20),
    ),
  );
}
