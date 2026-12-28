import 'dart:async';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';

import 'fake_api.dart';

const a = DirectCandidate(id: 'peer-a', displayName: 'A');
const b = DirectCandidate(id: 'peer-b', displayName: 'B');

class MemberApi extends ConversationFakeApi {
  final opens = <String, Completer<String>>{};
  bool failList = false;
  int loads = 0;
  (String, String)? cursor;

  @override
  Future<void> advanceDirectMessageReadCursor(
    String directMessageId,
    String messageId,
  ) async {
    cursor = (directMessageId, messageId);
  }

  @override
  Future<String> openDirectMessage(String id) =>
      (opens[id] = Completer<String>()).future;

  @override
  Future<List<DirectConversation>> directMessages() async {
    loads++;
    if (failList) throw StateError('offline');
    return [conversationA, conversationB];
  }

  @override
  Future<List<DirectCandidate>> directMessageCandidates() async => [a, b];
}

const roomForReturn = GuildChannel(
  id: 'voice',
  name: 'Комната',
  kind: ChannelKind.voice,
  admissionClosed: false,
);

AppState setupDesktopRoom(MemberApi api) => setup(api)
  ..topology = const ChannelTopology(
    revision: 1,
    categories: [
      ChannelCategory(
        id: 'general',
        name: 'General',
        channels: [roomForReturn],
      ),
    ],
  )
  ..profile = const OwnProfile(
    accountId: 'reader',
    login: 'test',
    displayName: 'Member',
    role: 'MEMBER',
  );

AppState setup(MemberApi api) {
  api.requests = 1;
  return AppState(api)
    ..phase = AppPhase.ready
    ..user = const SessionUser(accountId: 'reader', role: 'MEMBER')
    ..directMessages = [conversationA, conversationB];
}
