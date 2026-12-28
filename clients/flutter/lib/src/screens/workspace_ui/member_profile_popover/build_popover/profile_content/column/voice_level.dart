import 'package:boohtacord_desktop/src/widgets/participant_volume/personal.dart';

import '../../../../native_bindings.dart';
import '../../../../workspace_screen/near_voice/layout.dart';

Widget profileVoiceLevel(
  BuildContext context,
  AppState state,
  GuildMember member,
  RemoteParticipant participant, {
  bool personal = false,
}) {
  final level = state.participantVolume(participant) ?? 100;
  final change = state.bindParticipantVolume(participant, member.id);
  void flush() => unawaited(state.flushVoiceVolumes());
  final desktop = desktopShell(context);
  const caption = TextStyle(
    color: GcColors.textSecondary,
    fontSize: 13,
    height: 18 / 13,
  );
  return Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const SizedBox(height: GcSpacing.x4),
      Text(
        personal ? 'Звук только для меня' : 'Громкость участника',
        style: caption,
      ),
      const SizedBox(height: GcSpacing.x2),
      if (!desktop) ...[
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: Text('$level%', style: caption),
        ),
        const SizedBox(height: GcSpacing.x2),
      ],
      SliderTheme(
        data: SliderTheme.of(context).copyWith(
          activeTrackColor: GcColors.accent,
          thumbColor: GcColors.accent,
          inactiveTrackColor: GcColors.control.withValues(alpha: 0.55),
        ),
        child: desktop
            ? PersonalVolume(
                key: ObjectKey(participant),
                name: member.displayName,
                volume: level,
                restoreLevel: state.participantRestoreLevel(member.id),
                onChanged: change,
                onChangeEnd: flush,
              )
            : ParticipantVolumeSlider(
                name: member.displayName,
                volume: level,
                onChanged: change,
                onChangeEnd: flush,
              ),
      ),
    ],
  );
}
