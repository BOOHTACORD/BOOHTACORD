part of 'controller.dart';

// Read-through projection without terminal mutation or SDK capabilities.
class VoiceDisconnectView {
  VoiceDisconnectView._(this._state);
  final VoiceDisconnectState _state;
  VoiceDisconnectNotice? get notice => _state.notice;
  String? get leaseId => _state.leaseId;
  String? get channelId => _state.channelId;
  int get generation => _state.generation;
}
