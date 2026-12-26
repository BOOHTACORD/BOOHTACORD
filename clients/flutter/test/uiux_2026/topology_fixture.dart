part of 'dialog_visual_capture_test.dart';

const _text = GuildChannel(
  id: 'text',
  name: 'Общее',
  kind: ChannelKind.text,
  admissionClosed: false,
);
const _voice = GuildChannel(
  id: 'voice',
  name: 'Комната команды',
  kind: ChannelKind.voice,
  admissionClosed: false,
);
const _category = ChannelCategory(
  id: 'first',
  name: 'Основная',
  channels: [_text, _voice],
);

class _TopologyApi extends ApiClient {
  final release = Completer<void>();
  final calls = <String>[];
  int revision = 7;

  @override
  Future<ChannelTopology> topology() async =>
      ChannelTopology(revision: revision, categories: const [_category]);

  TopologyCommandResult result(String id, String requestId) =>
      TopologyCommandResult(
        requestId: requestId,
        revision: ++revision,
        resourceId: id,
        state: 'ACTIVE',
      );

  @override
  Future<TopologyCommandResult> createMemberChannel(
    String categoryId,
    String name,
    ChannelKind kind,
    String requestId,
  ) async {
    expect(categoryId, _category.id);
    expect(kind, ChannelKind.text);
    calls.add('create');
    await release.future;
    return result('new', requestId);
  }

  @override
  Future<TopologyCommandResult> archiveMemberText(
    String id,
    int expected,
    String requestId,
  ) async {
    expect(expected, revision);
    expect(id, _text.id);
    calls.add('archive');
    return result(id, requestId);
  }

  @override
  Future<TopologyCommandResult> closeMemberVoice(
    String id,
    int expected,
    String requestId,
  ) async {
    expect(expected, revision);
    expect(id, _voice.id);
    calls.add('close');
    return result(id, requestId);
  }
}

Future<AppState> _topologyState(_TopologyApi api) async {
  final state = AppState(api)
    ..user = const SessionUser(accountId: 'account-a', role: 'ADMINISTRATOR')
    ..topology = await api.topology();
  state.workspace.selectedChannel = _text;
  state.permissions.snapshot = const PermissionSnapshot(
    accountId: 'account-a',
    role: GuildRole.administrator,
    revision: 1,
    values: {
      GuildPermission.textCreate: true,
      GuildPermission.textDelete: true,
      GuildPermission.voiceCreate: true,
      GuildPermission.voiceDelete: true,
    },
  );
  addTearDown(state.dispose);
  return state;
}
