import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';

class VoiceEntryApi extends ApiClient {
  int voiceCredentialCalls = 0;

  @override
  Future<ChatMessagePage> messagePage(
    String channelId, {
    String? before,
    String? at,
  }) async => const ChatMessagePage(messages: []);

  @override
  Future<List<DirectConversation>> directMessages() async => const [];

  @override
  Future<List<DirectCandidate>> directMessageCandidates() async => const [];

  @override
  Future<(String, VoiceCredential)> voiceCredential(
    String channelId, {
    bool transfer = false,
    String? intentId,
  }) async {
    voiceCredentialCalls++;
    throw const ApiFailure('Проверочный отказ подключения');
  }
}
