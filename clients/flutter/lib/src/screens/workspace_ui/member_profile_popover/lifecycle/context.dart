import 'package:boohtacord_desktop/src/core/session/scope.dart';

import '../../native_bindings.dart';

import 'widget.dart';
import '../kick/feedback.dart';
import '../kick/request.dart';

abstract class WorkspaceMemberProfilePopoverStateContext
    extends State<WorkspaceMemberProfilePopover> {
  GuildMember? workspaceMember;
  String? workspaceError;
  bool workspaceLoading = false;
  int loadGeneration = 0;
  bool workspaceKicking = false;
  bool confirmingKick = false;
  KickFeedback? kickFeedback;
  int kickGeneration = 0;
  final kickFocus = FocusNode(debugLabel: 'member-kick');

  Future<void> workspaceLoad();
  Future<void> workspaceKick(RemoteParticipant participant);
  Widget workspaceBuildPopover(BuildContext context);
  void workspaceMutateView(VoidCallback action) => setState(action);

  void resetKick() {
    kickGeneration++;
    workspaceKicking = false;
    confirmingKick = false;
    kickFeedback = null;
  }

  @override
  void didUpdateWidget(covariant WorkspaceMemberProfilePopover oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.memberId == widget.memberId &&
        oldWidget.state == widget.state) {
      return;
    }
    oldWidget.state.removeListener(trackVoice);
    widget.state.addListener(trackVoice);
    loadGeneration++;
    workspaceMember = null;
    workspaceLoading = false;
    resetKick();
    voiceParticipantLeft = false;
    _voice = null;
    trackVoice();
    unawaited(workspaceLoad());
  }

  bool voiceParticipantLeft = false;
  SessionTicket? _session;
  (String?, String?, String?, bool, ObjectKey?)? _voice;
  void trackVoice() {
    final state = widget.state;
    final peer = state.voiceParticipantForAccount(widget.memberId);
    final next = (
      state.user?.accountId,
      state.voiceChannel?.id,
      peer?.sid,
      state.user?.isAdmin == true,
      peer == null ? null : ObjectKey(peer),
    );
    final replaced =
        _session != null && (!_session!.isCurrent || _voice?.$1 != next.$1);
    if (_session == null || replaced) _session = state.session.scope.capture();
    if (replaced) {
      loadGeneration++;
      workspaceLoading = false;
      workspaceMember = null;
      workspaceError = 'Сессия изменилась. Загрузите профиль заново.';
    }
    if (replaced || _voice != next) {
      voiceParticipantLeft =
          !replaced &&
          next.$3 == null &&
          (voiceParticipantLeft || _voice?.$3 != null);
      _voice = next;
      resetKick();
      if (peer == null) return;
      final request = KickRequest.pending(state, peer, widget.memberId);
      if (request == null) return;
      workspaceKicking = true;
      final generation = kickGeneration;
      unawaited(
        request.response.then((result) {
          if (!mounted ||
              generation != kickGeneration ||
              !request.ticket.isActive ||
              !identical(
                peer,
                state.voiceParticipantForAccount(widget.memberId),
              )) {
            return;
          }
          workspaceMutateView(() {
            workspaceKicking = false;
            kickFeedback = result;
          });
        }),
      );
    }
  }

  @override
  void dispose() {
    widget.state.removeListener(trackVoice);
    kickFocus.dispose();
    super.dispose();
  }
}
