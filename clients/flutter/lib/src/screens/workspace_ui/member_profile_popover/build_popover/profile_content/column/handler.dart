import 'moderation.dart';
import '../../../../participant_actions/social.dart';

import 'load_failure/handler.dart';
import 'header/handler.dart';
import 'voice_level.dart';
import '../../../../workspace_screen/near_voice/layout.dart';
import '../../member_summary/handler.dart';
import '../../../../member_profile_action_style/component.dart';
import '../../../../native_bindings.dart';
import '../../../lifecycle/context.dart';

extension MemberProfilePopoverColumnRenderer
    on WorkspaceMemberProfilePopoverStateContext {
  Column renderMemberProfilePopoverColumn(
    bool canMessage,
    bool canKick,
    RemoteParticipant? participant,
    BuildContext context,
  ) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (widget.actions == null)
        renderMemberProfilePopoverHeader()
      else
        Text(
          'Действия участника',
          style: Theme.of(context).textTheme.labelLarge,
        ),
      const SizedBox(height: GcSpacing.x4),
      if (workspaceLoading)
        Padding(
          padding: EdgeInsets.symmetric(vertical: 16),
          child: Semantics(liveRegion: true, child: Text('Загружаем профиль…')),
        )
      else if (workspaceError != null)
        renderMemberProfilePopoverLoadFailure()
      else if (workspaceMember case final member?) ...[
        if (widget.actions == null)
          renderMemberProfilePopoverMemberSummary(member)
        else
          Text(
            member.displayName,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        if (canMessage || canKick) ...[
          const SizedBox(height: GcSpacing.x4),
          if (widget.actions case final actions?)
            SocialActions(
              commands: actions,
              close: widget.onClose,
              message: () => widget.onOpenDirectMessage(member),
            )
          else if (canMessage)
            OutlinedButton(
              onPressed: member.id == widget.state.user?.accountId
                  ? null
                  : () => widget.onOpenDirectMessage(member),
              style: workspaceMemberProfileActionStyle,
              child: const Text('Сообщение'),
            ),
        ],
        if (widget.actions == null) ...moderation(canKick, participant),
        if (participant != null) ...[
          if (widget.actions != null) const Divider(),
          profileVoiceLevel(
            context,
            widget.state,
            member,
            participant,
            personal: widget.actions != null,
          ),
        ] else if (voiceParticipantLeft && desktopShell(context))
          Semantics(
            liveRegion: true,
            child: const Text(
              'Участник вышел из голосового канала. Громкость недоступна.',
            ),
          ),
        if (widget.state.voiceVolumeWarning != null)
          Semantics(
            liveRegion: true,
            child: Text(widget.state.voiceVolumeWarning!),
          ),
        if (widget.actions != null && canKick) ...[
          const Divider(),
          const Text('Для всего голосового канала'),
          ...moderation(canKick, participant),
        ],
      ],
    ],
  );
}
