import 'package:flutter/material.dart';

import '../theme.dart';
import '../design/action_button.dart';

class ProfileLoadFailure extends StatelessWidget {
  const ProfileLoadFailure({
    super.key,
    required this.message,
    required this.retry,
    this.stale = false,
    this.compact = false,
  });

  final String message;
  final VoidCallback retry;
  final bool stale;
  final bool compact;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Semantics(
        liveRegion: true,
        child: Text(
          stale ? '$message Данные могут быть устаревшими.' : message,
          style: const TextStyle(color: GcColors.dangerText),
        ),
      ),
      ActionButton(
        variant: ActionButtonVariant.secondary,
        onPressed: retry,
        icon: Icons.refresh,
        label: compact ? 'Повторить' : 'Повторить загрузку профиля',
        semanticLabel: 'Повторить загрузку профиля',
      ),
    ],
  );
}
