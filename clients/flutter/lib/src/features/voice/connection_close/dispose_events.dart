import '../lifecycle/controller.dart';

extension VoiceConnectionEventDisposal on VoiceController {
  Future<void> disposeVoiceEvents() async {
    final listener = voiceEvents;
    voiceEvents = null;
    await listener?.dispose();
  }
}
