import '../../../native_bindings.dart';
import '../../../member_profile_trigger/component.dart';
import '../../../search_avatar_foreground/component.dart';
import '../../../voice_avatar_color/component.dart';
import '../../lifecycle/context.dart';

extension ParticipantIdentity on WorkspaceVoiceParticipantCardContext {
  Widget participantIdentity(
    String displayName,
    VoiceParticipantPresentation presentation,
  ) {
    final avatarSeed = avatarIdentity ?? previewIdentity;
    final statusIcon = deafened
        ? Icons.headset_off
        : muted || microphoneUnavailable
        ? Icons.mic_off
        : presentation.isSpeaking
        ? Icons.graphic_eq
        : Icons.mic;
    final statusColor = deafened || muted
        ? GcColors.danger
        : microphoneUnavailable
        ? GcColors.warning
        : presentation.isSpeaking
        ? GcColors.success
        : GcColors.textSecondary;
    return MemberProfileTrigger(
      state: state,
      memberId: isLocal ? null : memberAccountId,
      name: displayName,
      child: Row(
        children: [
          AuthenticatedAvatar(
            state: state,
            name: displayName,
            avatarUrl: avatarUrl,
            radius: 17,
            backgroundColor: workspaceVoiceAvatarColor(avatarSeed),
            fallbackText: name.trim().isEmpty
                ? '?'
                : name.trim().characters.take(2).toString().toUpperCase(),
            fallbackColor: workspaceSearchAvatarForeground(avatarSeed),
            fallbackFontSize: 14,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Tooltip(
                        message: displayName,
                        child: Text(
                          displayName,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 15,
                            height: 1.35,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    Semantics(
                      label: presentation.label,
                      child: Tooltip(
                        message: presentation.label,
                        excludeFromSemantics: true,
                        child: Icon(statusIcon, size: 16, color: statusColor),
                      ),
                    ),
                  ],
                ),
                if (isLocal && displayName != 'Вы')
                  const Text(
                    'Вы',
                    style: TextStyle(
                      color: GcColors.textSecondary,
                      fontSize: 11,
                    ),
                  ),
                if (watchingScreen)
                  const Text(
                    'Смотрит трансляцию',
                    style: TextStyle(
                      color: GcColors.textSecondary,
                      fontSize: 11,
                      height: 1.15,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
