import 'package:livekit_client/livekit_client.dart';

import '../../../core/session/scope.dart';
import '../../../models.dart';
import '../lifecycle/controller.dart';
import '../../telemetry/action_scope/action.dart';
import 'enable.dart';

extension VoiceAdmissionRoomSetup on VoiceController {
  Future<void> setupAdmittedVoiceRoom(
    Room candidate,
    GuildChannel channel,
    bool listenerOnly,
    SessionTicket ticket,
    int revision,
    void Function() check,
  ) async {
    room = candidate;
    voiceChannel = channel;
    await syncRemoteVoiceSubscriptions(candidate);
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
