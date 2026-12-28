import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'slider.dart';

/// Actions only for a participant's incoming voice. The existing preference
/// owner supplies both levels and is the sole writer for all entry points.
class PersonalVolume extends StatelessWidget {
  const PersonalVolume({
    super.key,
    required this.name,
    required this.volume,
    required this.restoreLevel,
    required this.onChanged,
    required this.onChangeEnd,
    this.autofocus = false,
  });
  final String name;
  final int volume;
  final int restoreLevel;
  final ValueChanged<int> onChanged;
  final VoidCallback onChangeEnd;
  final bool autofocus;

  void apply(int level) {
    onChanged(level);
    onChangeEnd();
  }

  Widget stableLabel(String normal, String muted, {TextStyle? style}) =>
      IndexedStack(
        index: volume == 0 ? 1 : 0,
        alignment: Alignment.center,
        children: [
          for (final text in [normal, muted])
            Text(text, textAlign: TextAlign.center, style: style),
        ],
      );

  Widget action(Widget label, int target) => Semantics(
    label: name,
    child: TextButton(onPressed: () => apply(target), child: label),
  );

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.home): () => apply(0),
          const SingleActivator(LogicalKeyboardKey.end): () => apply(200),
        },
        child: ParticipantVolumeSlider(
          name: name,
          volume: volume,
          onChanged: onChanged,
          onChangeEnd: onChangeEnd,
          autofocus: autofocus,
        ),
      ),
      Semantics(
        liveRegion: true,
        child: stableLabel(
          'Только для вас на этом устройстве',
          'Приглушено для вас на этом устройстве',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ),
      const SizedBox(height: 4),
      action(
        stableLabel('Приглушить для меня', 'Вернуть звук'),
        volume == 0 ? restoreLevel : 0,
      ),
      action(const Text('Сбросить 100%', textAlign: TextAlign.center), 100),
    ],
  );
}
