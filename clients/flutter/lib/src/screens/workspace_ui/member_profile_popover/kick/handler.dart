import 'package:boohtacord_desktop/src/design/action_button.dart';

import '../../native_bindings.dart';
import '../lifecycle/context.dart';
import 'feedback.dart';

mixin WorkspaceMemberProfilePopoverStateWorkspaceKickBinding
    on WorkspaceMemberProfilePopoverStateContext {
  @override
  Future<void> workspaceKick(RemoteParticipant participant) async {
    if (workspaceKicking || confirmingKick || !mounted) return;
    final step = kickFeedback?.step ?? KickStep.confirm;
    if (step == KickStep.blocked) return;
    final state = widget.state;
    final actor = state.user?.accountId;
    final target = widget.memberId;
    final channel = state.voiceChannel?.id;
    final sid = participant.sid;
    final ticket = state.session.scope.capture();
    if (actor == null || actor == target || channel == null || sid.isEmpty) {
      return;
    }
    final generation = ++kickGeneration;
    bool current() =>
        mounted &&
        generation == kickGeneration &&
        ticket.isActive &&
        widget.state == state &&
        state.user?.accountId == actor &&
        state.user?.isAdmin == true &&
        widget.memberId == target &&
        workspaceMember?.id == target &&
        state.voiceChannel?.id == channel &&
        state.voiceParticipantForAccount(target)?.sid == sid;
    if (!current()) return;
    final ownedFocus = kickFocus.hasFocus;
    final checking = step == KickStep.check;
    if (!checking) {
      confirmingKick = true;
      try {
        final confirmed = await showConfirmationDialog<bool>(
          context: context,
          cancelOn: state,
          shouldCancel: () => !current(),
          builder: (context) => AlertDialog(
            title: const Text('Отключить от голоса?'),
            content: Text(
              'Отключить ${workspaceMember?.displayName} от голосового канала?',
            ),
            actions: [
              ActionButton(
                variant: ActionButtonVariant.secondary,
                autofocus: true,
                onPressed: () => Navigator.pop(context, false),
                label: 'Отмена',
              ),
              ActionButton(
                variant: ActionButtonVariant.destructive,
                onPressed: () => Navigator.pop(context, true),
                label: 'Отключить',
              ),
            ],
          ),
        );
        if (confirmed != true || !current()) return;
      } finally {
        if (generation == kickGeneration) confirmingKick = false;
      }
    }
    workspaceMutateView(() => workspaceKicking = true);
    // Disabled controls cede focus to the previous control in the same scope.
    // Restore it only if the user did not move elsewhere during the request.
    FocusNode? fallback;
    if (ownedFocus) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        scheduleMicrotask(() {
          if (current() && workspaceKicking) {
            fallback = FocusManager.instance.primaryFocus;
          }
        });
      });
    }
    late final KickFeedback result;
    try {
      result = checking
          ? KickFeedback.verify(
              await state.api.voiceParticipants(),
              channel,
              target,
            )
          : KickFeedback.result(
              await state.api.kickAdminVoiceParticipant(target),
            );
    } catch (cause) {
      result =
          checking &&
              !(cause is ApiFailure && [401, 403].contains(cause.status))
          ? KickFeedback.unavailable
          : KickFeedback.failure(cause);
    }
    if (!current()) return;
    workspaceMutateView(() {
      kickFeedback = result;
      workspaceKicking = false;
    });
    if (ownedFocus && result.step != KickStep.blocked) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!current()) return;
        final focus = FocusManager.instance.primaryFocus;
        if (focus == fallback || focus == null || focus is FocusScopeNode) {
          kickFocus.requestFocus();
        }
      });
    }
  }
}
