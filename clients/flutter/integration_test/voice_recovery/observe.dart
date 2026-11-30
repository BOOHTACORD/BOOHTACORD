import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

// Test diagnostics use public state only, never SDK internals, SDP/JWT or IDs.
Room observeVoiceRoom(RoomOptions options) {
  final room = Room(roomOptions: options);
  Timer(const Duration(seconds: 8), () {
    try {
      debugPrint(
        'ISSUE648_ROOM state=${room.connectionState.name} remotes=${room.remoteParticipants.length}',
      );
    } catch (_) {
      debugPrint('ISSUE648_ROOM_UNAVAILABLE');
    }
  });
  return room;
}
