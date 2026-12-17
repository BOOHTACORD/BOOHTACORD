import '../../features/session/lifecycle/controller.dart';
import '../../features/realtime/lifecycle/controller.dart';
import '../../features/realtime/dispatch/workspace.dart';
import '../../features/profile/state/refresh.dart';
import '../../features/voice/lifecycle/controller.dart';
import '../../features/voice/roster_state/controller.dart';
import '../../features/workspace/load_topology/controller.dart';
import '../../features/workspace/load_members/controller.dart';
import '../../features/workspace/load_directs/controller.dart';
import '../../features/notifications/message_events/controller.dart';
import '../../features/notifications/remote_lifecycle/controller.dart';
import '../../models.dart';
import 'owners.dart';

void configureRealtime(AppOwners app) {
  final notifications = MessageNotificationDispatch(
    app.session.scope,
    app.workspace,
    app.nativeNotifications,
    hasUser: () => app.session.user != null,
    isWelcome: (event) async {
      final page = await app.api.messagePage(
        event.payload['channel_id'] as String,
        at: event.payload['message_id'] as String,
      );
      return page.messages.any(
        (message) =>
            message.id == event.payload['message_id'] &&
            message.kind == 'SYSTEM_WELCOME' &&
            !message.deleted,
      );
    },
  );
  app.realtime = RealtimeController(
    app.api,
    app.session.scope,
    isReady: () => app.session.phase == AppPhase.ready,
    expire: app.session.expire,
    invalidatePresence: () => app.workspace.guildPresence.invalidate(),
    onSocketStart: () {
      app.maintenance.authSocketStart();
      app.voiceRoster.sharedSocketStart();
    },
    onSocketEnd: () {
      app.permissions.invalidateRealtime();
      app.workspace.invalidateRealtimeTopology();
      app.workspace.invalidateRealtimeMembers();
      app.workspace.invalidateRealtimeDirects();
      app.maintenance.authSocketEnd();
      app.voiceRoster.sharedSocketEnd();
    },
    dispatch: WorkspaceRealtimeDispatch(
      app.workspace,
      app.conversation,
      captureCurrent: () => app.realtime.admission(),
      voiceRevoked: (payload) => app.voice.dispatchVoiceRevocation(
        payload,
        moveToAfk: (channelId) async {
          final channel = app.workspace.topology?.categories
              .expand((category) => category.channels)
              .where(
                (channel) =>
                    channel.id == channelId &&
                    channel.kind == ChannelKind.voice,
              )
              .firstOrNull;
          if (channel != null) {
            await app.voice.joinVoice(
              channel,
              listenerOnly: true,
              trigger: VoiceJoinTrigger.afkMove,
            );
          }
        },
      ),
      permissionsChanged: app.permissions.refreshStrict,
      notifyMessage: notifications.call,
      notificationHint: app.remoteNotifications.realtime,
      rosterEvent: app.voiceRoster.acceptSocketEvent,
      maintenanceEvent: app.maintenance.acceptRealtimeEvent,
      guildChanged: app.guildProfile.refresh,
      screenViewersChanged: app.voice.screenViewerPresence.refreshFromHint,
      profileChanged: (userId, revision) async {
        if (app.session.user?.accountId == userId) {
          await app.profileOwner.refreshProfileIfNewer(revision);
        }
      },
      screenPreviewUpdated: app.voice.receiveScreenPreviewHint,
      screenPreviewInvalidated: app.voice.receiveScreenPreviewInvalidation,
    ).call,
  )..addListener(app.notifyListeners);
}
