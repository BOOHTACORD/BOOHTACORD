import 'indicators.dart';
import '../voice_avatar_color/component.dart';
import '../native_bindings.dart';
import '../navigation_density/row.dart';
import '../member_profile_trigger/component.dart';

class WorkspaceVoiceNavigationMemberRow extends StatelessWidget {
  const WorkspaceVoiceNavigationMemberRow({
    super.key,
    required this.state,
    required this.name,
    required this.accountId,
    required this.muted,
    required this.speaking,
    required this.screenSharing,
    this.microphoneUnavailable = false,
    this.deafened = false,
  });

  final AppState state;
  final String name;
  final String? accountId;
  final bool muted;
  final bool microphoneUnavailable;
  final bool deafened;
  final bool speaking;
  final bool screenSharing;
  @override
  Widget build(BuildContext context) {
    final presentation = VoiceParticipantPresentation.resolve(
      muted: muted,
      microphoneUnavailable: microphoneUnavailable,
      deafened: deafened,
      speaking: speaking,
    );
    final ring =
        presentation.isSpeaking &&
        Theme.of(context).platform == TargetPlatform.windows;
    final member = accountId == null
        ? null
        : state.members.where((item) => item.id == accountId).firstOrNull;
    return NavigationRow(
      state: state,
      builder: (density) => MemberProfileTrigger(
        state: state,
        memberId: accountId,
        name: name,
        navigation: density != null,
        actionSize: density?.minimum ?? GcLayout.touchTargetSize,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: density?.minimum ?? GcLayout.touchTargetSize,
          ),
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: density?.padding ?? 4),
            child: Row(
              children: [
                AuthenticatedAvatar(
                  state: state,
                  name: name,
                  avatarUrl: member?.avatarUrl,
                  radius: 12,
                  borderColor: ring ? GcColors.success : null,
                  borderWidth: ring ? 2 : 0,
                  backgroundColor: workspaceVoiceAvatarColor(accountId ?? name),
                  fallbackText: _voiceNavigationInitials(name),
                ),
                SizedBox(width: density?.gap ?? 8),
                Expanded(
                  child: Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: presentation.isSpeaking
                          ? GcColors.success
                          : GcColors.textSecondary,
                      fontSize: 12,
                      fontWeight: presentation.isSpeaking
                          ? FontWeight.w600
                          : FontWeight.w400,
                    ),
                  ),
                ),
                NavigationIndicators(
                  presentation: presentation,
                  screenSharing: screenSharing,
                  deafened: deafened,
                  muted: muted,
                  microphoneUnavailable: microphoneUnavailable,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

String _voiceNavigationInitials(String name) {
  final letters = RegExp(r'\p{L}', unicode: true);
  final initials = name.runes
      .map(String.fromCharCode)
      .where((letter) => letters.hasMatch(letter))
      .take(2)
      .join();
  return initials.isEmpty ? 'У' : initials.toUpperCase();
}
