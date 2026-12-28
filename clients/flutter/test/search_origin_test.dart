import 'package:boohtacord_desktop/src/core/session/scope.dart';
import 'package:boohtacord_desktop/src/features/workspace/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/workspace/search/session.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const old = GuildChannel(
    id: 'text',
    name: 'Before',
    kind: ChannelKind.text,
    admissionClosed: false,
  );
  const peer = DirectConversation(
    id: 'direct',
    participantId: 'peer',
    displayName: 'Before',
    unreadCount: 0,
  );
  const session = WorkspaceSearchSession(
    query: 'example',
    scope: 'current',
    scrollOffset: 32,
    shouldSearch: true,
  );
  late WorkspaceController owner;
  final opened = <Object>[];
  setUp(() {
    opened.clear();
    owner = WorkspaceController(
      ApiClient(),
      SessionScope(),
      effects: WorkspaceEffects(
        selectChannel: (value, {socketCurrent}) async => opened.add(value),
        openDirect: (value) async => opened.add(value),
        invalidateText: () {},
        clearText: () {},
        clearDirect: () {},
        error: (_) {},
        message: (_) => 'error',
      ),
    );
    addTearDown(owner.dispose);
  });

  test('back uses the current channel and retains its query', () async {
    const current = GuildChannel(
      id: 'text',
      name: 'After',
      kind: ChannelKind.text,
      admissionClosed: false,
    );
    owner.selectedChannel = old;
    owner.searchSessions['channel:text'] = session;
    owner.openSearchPanel();
    owner.topology = const ChannelTopology(
      revision: 2,
      categories: [
        ChannelCategory(id: 'group', name: 'Group', channels: [current]),
      ],
    );
    await owner.returnFromSearchContext(reopen: true);
    expect(opened.single, same(current));
    expect(owner.selectedChannel, same(current));
    expect(owner.searchSessions['channel:text'], same(session));
    expect(owner.workspacePanel, WorkspacePanel.search);
  });

  test('back follows the same peer but never a replacement peer', () async {
    final current = peer.withUnreadCount(2);
    owner.selectedDirectMessage = peer;
    owner.searchSessions['dm:direct'] = session;
    owner.openSearchPanel();
    owner.directMessages = [current];
    await owner.returnFromSearchContext(reopen: true);
    expect(opened.single, same(current));
    expect(owner.selectedDirectMessage, same(current));
    owner.directMessages = const [
      DirectConversation(
        id: 'direct',
        participantId: 'another',
        displayName: 'Other',
        unreadCount: 0,
      ),
    ];
    owner.loadingSearchContext = true;
    await owner.returnFromSearchContext(reopen: true);
    expect(opened, hasLength(1));
    expect(owner.searchSessions, isEmpty);
    expect(owner.loadingSearchContext, isFalse);
    expect(owner.workspacePanel, WorkspacePanel.none);
  });

  test('back cannot restore a channel without a current topology', () async {
    owner.selectedChannel = old;
    owner.searchSessions['channel:text'] = session;
    owner.openSearchPanel();
    owner.selectedChannel = null;
    await owner.returnFromSearchContext(reopen: true);
    expect(opened, isEmpty);
    expect(owner.searchSessions, isEmpty);
    expect(owner.workspacePanel, WorkspacePanel.none);
  });
}
