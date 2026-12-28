import '../../../native_bindings.dart';
import '../../../participant_actions/commands.dart';
import '../../../workspace_screen/near_voice/layout.dart';
import '../../lifecycle/context.dart';
import 'identity.dart';

extension VoiceParticipantCardParticipantDetailsRenderer
    on WorkspaceVoiceParticipantCardContext {
  Widget renderVoiceParticipantCardDetails(
    BuildContext context,
    VoiceParticipantPresentation presentation,
  ) {
    final displayName = name.trim().isEmpty ? 'Участник' : name;
    final unified =
        desktopShell(context) &&
        state.user != null &&
        participantTarget(state, memberAccountId);
    final volumeMenu =
        unified || volume == null || onVolumeChanged == null || isLocal
        ? null
        : ParticipantVolumeMenu(
            key: ValueKey(memberAccountId),
            restoreLevel: desktopShell(context) && memberAccountId != null
                ? state.participantRestoreLevel(memberAccountId!)
                : null,
            warning: state.voiceVolumeWarning,
            name: displayName,
            volume: volume!,
            onChanged: onVolumeChanged!,
            onChangeEnd: () => unawaited(state.flushVoiceVolumes()),
          );

    final identity = participantIdentity(displayName, presentation);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
      child: LayoutBuilder(
        builder: (context, constraints) {
          if (volumeMenu == null) return identity;
          // Avatar, gaps, microphone and menu need 120 dp. Allow eight em for the name.
          final scaled = MediaQuery.textScalerOf(context).scale(15);
          if (constraints.maxWidth < 120 + scaled * 8) {
            return Column(
              children: [
                identity,
                Align(alignment: Alignment.centerRight, child: volumeMenu),
              ],
            );
          }
          return Row(
            children: [
              Expanded(child: identity),
              const SizedBox(width: 8),
              volumeMenu,
            ],
          );
        },
      ),
    );
  }
}
