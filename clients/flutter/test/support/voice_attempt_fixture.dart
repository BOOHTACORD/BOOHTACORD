import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/voice/attempt_owner/controller.dart'
    as owner;

// A white-box fixture port for preserved tests; never imported by product code.
extension VoiceAttemptFixtureAccess on Object {
  owner.VoiceAttemptFixture get voiceAttemptFixture {
    final controller = this is owner.VoiceController
        ? this as owner.VoiceController
        : (this as AppState).voice;
    return owner.VoiceAttemptTestFixture(controller).attemptFixture;
  }
}
