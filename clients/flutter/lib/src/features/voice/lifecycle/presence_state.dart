import 'package:flutter/foundation.dart';

import '../../../services/api_client.dart';
import '../screen_viewer_presence/controller.dart';

mixin VoiceScreenPresenceState on ChangeNotifier {
  ApiClient get api;

  List<String> screenViewerAccountIds = const [];
  List<String> ownerScreenViewerAccountIds = const [];

  late final ScreenViewerPresenceController screenViewerPresence =
      ScreenViewerPresenceController(
        togglePresence: (viewerLeaseId, ownerLeaseId, trackSid, watching) =>
            watching
            ? api.setScreenViewerPresence(viewerLeaseId, ownerLeaseId, trackSid)
            : api.stopScreenViewerPresence(
                viewerLeaseId,
                ownerLeaseId,
                trackSid,
              ),
        clearOwnerAudience: api.clearScreenViewerAudience,
        readOwnerAudience: api.readScreenViewerAccounts,
        readViewerAudience: api.readScreenViewerAccountsForViewer,
        onViewerAudienceChanged: (accountIds) {
          screenViewerAccountIds = accountIds;
          notifyListeners();
        },
        onOwnerAudienceChanged: (accountIds) {
          ownerScreenViewerAccountIds = accountIds;
          notifyListeners();
        },
      );
}
