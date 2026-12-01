part of '../controller.dart';

extension VoiceConnectionEventDisposal on VoiceController {
  Future<void> disposeVoiceEvents() async {
    final listener = voiceEvents;
    _voiceEvents = null;
    await listener?.dispose();
  }
}
