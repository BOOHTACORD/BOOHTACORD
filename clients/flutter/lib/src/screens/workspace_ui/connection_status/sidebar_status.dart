import '../../../features/realtime/lifecycle/controller.dart';
import '../native_bindings.dart';
import 'component.dart';

class SidebarStatus extends StatelessWidget {
  const SidebarStatus({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: Listenable.merge([state, state.realtime, state.voiceRoster]),
    builder: (context, _) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: WorkspaceConnectionStatus(
        chatConnected: state.realtime.connected,
        chatConnecting:
            state.realtime.connecting || state.realtime.socket != null,
        voiceInDock: state.voiceChannel != null,
        voicePhase:
            state.voicePhase == VoicePhase.joining &&
                state.voice.voiceRecoveryActive
            ? VoicePhase.reconnecting
            : state.voicePhase,
        voiceStatusDismissedAfterLeave:
            state.voice.voiceStatusDismissedAfterLeave,
        rosterPhase: state.voiceRoster.phase,
        rosterRetained: state.voiceRoster.voiceRosters != null,
        lastUpdatedAt: state.voiceRoster.lastUpdatedAt,
        rosterCanRetry: state.voiceRoster.canRetry,
        onRetryChat: state.realtime.retryNow,
        onRetryRoster: () => state.refreshVoiceRosters(),
      ),
    ),
  );
}
