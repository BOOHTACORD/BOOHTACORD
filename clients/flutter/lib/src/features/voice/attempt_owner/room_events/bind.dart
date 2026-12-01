part of '../controller.dart';

extension VoiceRoomEventsBind on VoiceController {
  void bindVoiceRoomEvents(Room room) {
    final ticket = scope.capture();
    final revision = operationRevision;
    bool owns() =>
        active(ticket, revision) &&
        (identical(this.room, room) || identical(pendingRoom, room));
    final listener = room.createListener();
    _voiceEvents = listener;
    soundObserver?.pause();
    soundObserver = bindRoomSounds(room, listener, sounds, owns);
    bindConnection(room, listener, owns);
    bindRemoteTracks(room, listener, owns);
    bindLocalTracks(room, listener, owns);
  }
}
