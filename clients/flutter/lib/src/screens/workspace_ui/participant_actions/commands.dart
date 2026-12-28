import '../../../core/session/scope.dart';
import '../native_bindings.dart';

class ParticipantScreenAccess extends InheritedWidget {
  const ParticipantScreenAccess({
    super.key,
    required this.select,
    required super.child,
  });
  final ValueChanged<String> select;
  static ValueChanged<String>? of(BuildContext context) => context
      .dependOnInheritedWidgetOfExactType<ParticipantScreenAccess>()
      ?.select;
  @override
  bool updateShouldNotify(ParticipantScreenAccess oldWidget) =>
      select != oldWidget.select;
}

bool participantTarget(AppState state, String? id) =>
    id != null &&
    id != state.user?.accountId &&
    RegExp(
      r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      caseSensitive: false,
    ).hasMatch(id);

class ParticipantCommands {
  ParticipantCommands(this.state, this.target, this.openProfile, this.select)
    : _ticket = state.session.scope.capture(),
      _actor = state.user?.accountId,
      _admin = state.user?.isAdmin == true,
      _room = state.room,
      _channel = state.voiceChannel?.id,
      _revision = state.workspace.selectionRevision,
      _panel = state.workspacePanel,
      _peer = state.voiceParticipantForAccount(target),
      _sid = state.voiceParticipantForAccount(target)?.sid;

  final AppState state;
  final String target;
  final VoidCallback openProfile;
  final ValueChanged<String>? select;
  final SessionTicket _ticket;
  final bool _admin;
  final String? _actor, _channel, _sid;
  final Room? _room;
  final int _revision;
  final WorkspacePanel _panel;
  final RemoteParticipant? _peer;

  bool get current =>
      _ticket.isActive &&
      _actor != null &&
      state.user?.accountId == _actor &&
      state.user?.isAdmin == _admin &&
      participantTarget(state, target) &&
      identical(_room, state.room) &&
      _channel == state.voiceChannel?.id &&
      _revision == state.workspace.selectionRevision &&
      _panel == state.workspacePanel &&
      identical(_peer, state.voiceParticipantForAccount(target)) &&
      _peer?.sid == _sid;
  RemoteParticipant? get participant =>
      current && _channel != null && _sid?.isNotEmpty == true ? _peer : null;
  bool get canKick => _admin && participant != null;

  VoidCallback? watch(VoidCallback close) {
    final peer = participant;
    if (peer == null ||
        select == null ||
        state.selectedRemoteScreenViewerIdentity == peer.identity) {
      return null;
    }
    final screen = firstDiscoverableRemoteScreenPublication(peer);
    if (screen == null || screen.sid.isEmpty) return null;
    final source = screen.sid;
    return () {
      if (!current ||
          firstDiscoverableRemoteScreenPublication(peer)?.sid != source ||
          state.selectedRemoteScreenViewerIdentity == peer.identity) {
        return;
      }
      close();
      select!(peer.identity);
    };
  }
}
