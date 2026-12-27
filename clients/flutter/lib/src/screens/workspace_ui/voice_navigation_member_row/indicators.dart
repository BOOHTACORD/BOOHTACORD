import '../native_bindings.dart';

class NavigationIndicators extends StatelessWidget {
  const NavigationIndicators({
    super.key,
    required this.presentation,
    required this.screenSharing,
    required this.deafened,
    required this.muted,
    required this.microphoneUnavailable,
  });

  final VoiceParticipantPresentation presentation;
  final bool screenSharing;
  final bool deafened;
  final bool muted;
  final bool microphoneUnavailable;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      if (screenSharing)
        const Padding(
          padding: EdgeInsets.only(left: 4),
          child: Tooltip(
            message: 'Показывает экран',
            child: Icon(
              Icons.desktop_windows_outlined,
              size: 16,
              color: GcColors.accentText,
            ),
          ),
        ),
      Padding(
        padding: const EdgeInsets.only(left: 4),
        child: Tooltip(
          message: presentation.label,
          child: Icon(
            deafened
                ? Icons.headset_off
                : presentation.isSpeaking
                ? Icons.graphic_eq
                : muted || microphoneUnavailable
                ? Icons.mic_off_outlined
                : Icons.mic_none,
            size: 16,
            color: deafened
                ? GcColors.danger
                : microphoneUnavailable
                ? GcColors.warning
                : muted
                ? GcColors.muted
                : GcColors.textSecondary,
          ),
        ),
      ),
    ],
  );
}
