import 'package:boohtacord_desktop/src/core/session/scope.dart';

import '../../native_bindings.dart';

import 'widget.dart';
import '../kick/feedback.dart';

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
    trackVoice();
    unawaited(workspaceLoad());
  }

  SessionTicket? _session;
  (String?, String?, String?, bool)? _voice;
  void trackVoice() {
    final state = widget.state;
    final next = (
      state.user?.accountId,
      state.voiceChannel?.id,
      state.voiceParticipantForAccount(widget.memberId)?.sid,
      state.user?.isAdmin == true,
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
      _voice = next;
      resetKick();
    }
  }

  @override
  void dispose() {
    widget.state.removeListener(trackVoice);
    kickFocus.dispose();
    super.dispose();
  }
}
