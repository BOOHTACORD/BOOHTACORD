import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../topology_state/fields.dart';

extension RenderAdminVoiceAdmissionAction on AdminScreenStateContext {
  List<Widget> renderAdminVoiceAdmission(GuildChannel channel) {
    final owner = adminTopologyMutations;
    final same = owner.voiceTarget == channel.id;
    final denied = same && owner.voiceDenied;
    final closed = channel.admissionClosed || (same && owner.needsInspection);
    final inspection = same && adminFeedbackTask == AdminChannelTask.danger
        ? owner.inspection
        : null;
    return [
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (!closed && !denied)
            OutlinedButton(
              onPressed: channelCommand(
                () => adminCloseVoiceAdmission([channel]),
              ),
              child: const Text('Закрыть вход'),
            ),
          if (!denied)
            OutlinedButton(
              onPressed: channelCommand(
                () => owner.inspectVoiceClosure(channel),
              ),
              child: const Text('Проверить состояние'),
            ),
          if (inspection != null)
            TextButton(
              onPressed: adminBusy
                  ? null
                  : () => showDialog<void>(
                      context: context,
                      builder: (dialog) => AlertDialog(
                        scrollable: true,
                        title: const Text('Технические сведения'),
                        content: Text(inspection.details),
                        actions: [
                          TextButton(
                            autofocus: true,
                            onPressed: () => Navigator.pop(dialog),
                            child: const Text('Закрыть'),
                          ),
                        ],
                      ),
                    ),
              child: const Text('Технические сведения'),
            ),
        ],
      ),
      if (denied && adminFeedbackTask != AdminChannelTask.danger)
        const Text('Проверьте права на управление голосовым каналом.'),
      if (channel.admissionClosed &&
          inspection == null &&
          !denied &&
          adminFeedbackTask != AdminChannelTask.danger)
        const Text(
          'Вход уже закрыт. Проверьте состояние отключения участников.',
        ),
    ];
  }
}
