import 'package:livekit_client/livekit_client.dart';

import '../lifecycle/controller.dart';

extension VoiceAdmissionReady on VoiceController {
  void markVoiceAdmissionReady(Room candidate) {
    voiceParticipantSoundTracker.seed(
      candidate.remoteParticipants.values.map(
        (participant) => participant.identity,
      ),
    );
    startVoiceConnectionStatsPolling(candidate);
    observeVoiceStreamStarts(candidate);
  }
}
