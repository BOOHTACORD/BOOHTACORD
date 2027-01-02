import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';

import 'issue689_support.dart' show TrackedPublicSocket;

class DelayedHistoryApi extends ApiClient {
  String? heldChannel;
  final held = Completer<void>();
  final release = Completer<void>();
  int completedTopologies = 0;
  final _created = <String, String>{};

  // A channel update can finish topology before the message event has
  // applied. Only the exact durable cursor proves the seed was processed.
  bool seedDelivered(AppState app) {
    final cursor = app.realtime.delivery.cursor;
    return cursor != null &&
        app.conversation.messages.any(
          (message) =>
              message.body == 'Synthetic history fence' &&
              _created[message.id] == cursor,
        );
  }

  @override
  Future<WebSocket> openRealtime({String? after, HttpClient? client}) async =>
      _HistorySocket(
        await super.openRealtime(after: after, client: client),
        _created,
      );

  @override
  Future<ChannelTopology> topology() async {
    final result = await super.topology();
    completedTopologies++;
    return result;
  }

  @override
  Future<ChatMessagePage> messagePage(
    String channelId, {
    String? before,
    String? at,
  }) async {
    // Reserve the next base page at request time, before any response races.
    final hold = channelId == heldChannel && before == null && at == null;
    if (hold) heldChannel = null;
    final page = await super.messagePage(channelId, before: before, at: at);
    if (hold) {
      held.complete();
      await release.future;
    }
    return page;
  }
}

class _HistorySocket extends TrackedPublicSocket {
  _HistorySocket(super.inner, this.created);
  final Map<String, String> created;

  @override
  StreamSubscription<dynamic> listen(
    void Function(dynamic)? onData, {
    Function? onError,
    void Function()? onDone,
    bool? cancelOnError,
  }) => super.listen(
    (raw) {
      final envelope = raw is String ? jsonDecode(raw) : null;
      if (envelope case {
        'kind': 'message.created',
        'event_id': String event,
        'payload': {'message_id': String message},
      }) {
        created[message] = event;
      }
      onData?.call(raw);
    },
    onError: onError,
    onDone: onDone,
    cancelOnError: cancelOnError,
  );
}
