import '../../../core/http/facade_base.dart';
import 'api.dart';
import 'result.dart';
import 'closure.dart';

mixin VoiceAdmissionFacade on ApiFacadeBase {
  late final _voiceAdmission = VoiceAdmissionApi(transport);

  Future<VoiceClosure> inspectVoiceClosure(String channelId) =>
      transport.run(() => _voiceAdmission.inspect(channelId));

  Future<VoiceAdmissionCloseResult> closeVoiceAdmission({
    required String channelId,
    required int expectedRevision,
  }) => transport.run(
    () => _voiceAdmission.closeVoiceAdmission(
      channelId: channelId,
      expectedRevision: expectedRevision,
    ),
  );
}
