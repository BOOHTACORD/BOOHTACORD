import 'package:flutter/material.dart';

import '../../profile/content_mode.dart';

class ContentModePicker extends StatelessWidget {
  const ContentModePicker({
    super.key,
    required this.value,
    required this.onChanged,
  });

  final ScreenShareContentMode value;
  final ValueChanged<ScreenShareContentMode> onChanged;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Содержимое экрана',
          style: Theme.of(context).textTheme.titleSmall,
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _choice(ScreenShareContentMode.motion, 'Движение'),
            _choice(ScreenShareContentMode.text, 'Текст'),
          ],
        ),
      ],
    ),
  );

  Widget _choice(ScreenShareContentMode mode, String label) => Builder(
    builder: (context) => ChoiceChip(
      key: ValueKey('screen-content-${mode.name}'),
      label: Text(label),
      selected: value == mode,
      onSelected: (_) {
        onChanged(mode);
        // Reveal only the clipped edge. A fully visible choice stays in place.
        for (final edge in [
          ScrollPositionAlignmentPolicy.keepVisibleAtStart,
          ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
        ]) {
          Scrollable.ensureVisible(context, alignmentPolicy: edge);
        }
      },
    ),
  );
}
