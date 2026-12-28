part of 'component.dart';

enum _StatusTone { connected, voice, reconnecting, unavailable, inactive }

class _ConnectionStatusItem extends StatelessWidget {
  const _ConnectionStatusItem({
    super.key,
    required this.label,
    required this.tone,
    required this.liveRegion,
  });

  final String label;
  final _StatusTone tone;
  final bool liveRegion;

  Color get _color => switch (tone) {
    _StatusTone.connected => GcColors.success,
    _StatusTone.voice => GcColors.voice,
    _StatusTone.reconnecting => GcColors.warning,
    _StatusTone.unavailable => GcColors.danger,
    _StatusTone.inactive => GcColors.muted,
  };

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: const EdgeInsets.only(top: 6),
        child: DecoratedBox(
          decoration: BoxDecoration(color: _color, shape: BoxShape.circle),
          child: const SizedBox(width: 8, height: 8),
        ),
      ),
      const SizedBox(width: 8),
      Expanded(
        child: Semantics(
          liveRegion: liveRegion,
          child: Text(
            label,
            softWrap: true,
            style: const TextStyle(
              color: GcColors.textSecondary,
              fontSize: GcTypography.small,
              height: 1.35,
            ),
          ),
        ),
      ),
    ],
  );
}

class _ConnectionStatusAction extends StatelessWidget {
  const _ConnectionStatusAction({
    required this.label,
    required this.icon,
    required this.largeText,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final bool largeText;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.centerLeft,
    child: TextButton.icon(
      onPressed: onPressed,
      icon: largeText ? null : Icon(icon, size: 16),
      label: Text(label, softWrap: true),
      style: TextButton.styleFrom(
        foregroundColor: GcColors.text,
        backgroundColor: GcColors.raised,
        disabledForegroundColor: GcColors.disabled,
        minimumSize: const Size(0, 40),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        alignment: Alignment.centerLeft,
        tapTargetSize: MaterialTapTargetSize.padded,
        shape: RoundedRectangleBorder(
          side: const BorderSide(color: GcColors.borderSubtle),
          borderRadius: BorderRadius.circular(GcRadii.sm),
        ),
      ),
    ),
  );
}
