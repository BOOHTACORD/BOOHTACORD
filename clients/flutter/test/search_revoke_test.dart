import 'dart:async';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/workspace/lifecycle/controller.dart';
import 'package:boohtacord_desktop/src/features/workspace/search/session.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';

class _Api extends ApiClient {
  final started = Completer<void>();
  final page = Completer<ChatMessagePage>();

  @override
  Future<ChannelTopology> topology() async =>
      const ChannelTopology(revision: 2, categories: []);

  @override
  Future<ChatMessagePage> messagePage(String id, {String? before, String? at}) {
    started.complete();
    return page.future;
  }

  @override
  Future<List<DirectConversation>> directMessages() async => const [];

  @override
  Future<List<DirectCandidate>> directMessageCandidates() async => const [];
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const saved = WorkspaceSearchSession(
    query: 'demo',
    scope: 'current',
    scrollOffset: 0,
    shouldSearch: true,
  );
  test('removing a channel fences an in-flight search context', () async {
    final api = _Api();
    final state = AppState(api);
    addTearDown(state.dispose);
    final owner = state.workspace;
    const channel = GuildChannel(
      id: 'text',
      name: 'Channel',
      kind: ChannelKind.text,
      admissionClosed: false,
    );
    owner.topology = const ChannelTopology(
      revision: 1,
      categories: [
        ChannelCategory(id: 'group', name: 'Group', channels: [channel]),
      ],
    );
    owner.selectedChannel = channel;
    owner.searchSessions['channel:text'] = saved;
    owner.openSearchPanel();
    final result = owner.openSearchContext(
      SearchMessage(
        id: 'target',
        kind: SearchMessageKind.channel,
        conversationId: 'text',
        authorId: 'author',
        body: 'sample',
        createdAt: DateTime.utc(2026),
        revision: 1,
      ),
    );
    await api.started.future;
    await owner.refreshTopology(strict: true);
    api.page.complete(
      ChatMessagePage(
        messages: [
          ChatMessage(
            id: 'target',
            channelId: 'text',
            authorId: 'author',
            body: 'sample',
            createdAt: DateTime.utc(2026),
            deleted: false,
            revision: 1,
          ),
        ],
      ),
    );
    await result;
    expect(owner.searchContextTextMessages, isEmpty);
    expect(owner.searchContextMessage, isNull);
    expect(owner.searchContextError, isNotNull);
    expect(owner.loadingSearchContext, isFalse);
    expect(owner.searchSessions, isEmpty);
    await owner.returnFromSearchContext(reopen: true);
    expect(owner.workspacePanel, WorkspacePanel.none);
  });

  test('revoked DM drops only its own search state', () async {
    final state = AppState(_Api());
    addTearDown(state.dispose);
    final owner = state.workspace;
    const peer = DirectConversation(
      id: 'direct',
      participantId: 'peer',
      displayName: 'Sample',
      unreadCount: 0,
    );
    owner.directMessages = [peer];
    owner.selectedDirectMessage = peer;
    owner.searchSessions.addAll({'dm:direct': saved, 'channel:other': saved});
    owner.openSearchPanel();
    final epoch = owner.searchSessionEpoch;
    await owner.refreshDirectMessages(strict: true);
    expect(owner.selectedDirectMessage, isNull);
    expect(owner.searchOriginDirectMessage, isNull);
    expect(owner.searchSessions, {'channel:other': saved});
    expect(owner.searchSessionEpoch, greaterThan(epoch));
  });
}
