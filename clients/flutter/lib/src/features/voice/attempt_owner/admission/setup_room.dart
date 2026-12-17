part of '../controller.dart';

extension VoiceAdmissionRoomSetup on VoiceController {
  Future<void> setupAdmittedVoiceRoom(
    Room candidate,
    GuildChannel channel,
    bool listenerOnly,
    SessionTicket ticket,
    int revision,
    void Function() check, {
    required bool restoreDeafen,
  }) async {
    _room = candidate;
    _voiceChannel = channel;
    await syncRemoteVoiceSubscriptions(candidate);
    if (restoreDeafen) {
      await deafenRemoteAudio(candidate);
      check();
      await publishVoiceDeafened(api.transport, leaseId!, true)
          .timeout(const Duration(seconds: 5));
      check();
    }
    await applySavedVoiceVolumes(candidate);
    check();
    if (!listenerOnly) ActionScope.current?.step('microphone');
    await enableVoiceMicrophone(
      candidate,
      listenerOnly || !microphoneAllowed,
      ticket,
      revision,
    );
    check();
    await syncVoicePlaybackForeground();
    check();
  }
}
