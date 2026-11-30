import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:livekit_client/src/internal/events.dart';

// Diagnostics contain only event kinds and transport states, never SDP/JWT/IDs.
Room observeVoiceRoom(RoomOptions options) {
  final room = Room(roomOptions: options);
  room.engine.events.listen((event) {
    if (event is EnginePeerStateUpdatedEvent) {
      debugPrint('ISSUE648_PEER primary=${event.isPrimary} state=${event.state.name}');
    }
  });
  room.engine.signalClient.events.listen((event) {
    if (event is SignalOfferEvent) debugPrint('ISSUE648_SIGNAL_OFFER');
  });
  Timer(const Duration(seconds: 8), () async {
    try {
      final reports = await room.engine.primary?.pc.getStats();
      final states = reports?.where((r) => r.type == 'candidate-pair')
          .map((r) => r.values['state']).toList();
      debugPrint('ISSUE648_PAIR_STATES=$states');
    } catch (_) {
      debugPrint('ISSUE648_STATS_UNAVAILABLE');
    }
  });
  return room;
}
