import '../lifecycle/context.dart';
import '../native_bindings.dart';
import '../topology_state/fields.dart';

extension AdminChannelFeedback on AdminScreenStateContext {
  Widget renderChannelFeedback(AdminChannelTask task, GuildChannel? channel) {
    final voice =
        task == AdminChannelTask.danger && channel?.kind == ChannelKind.voice;
    final owner = adminTopologyMutations;
    final measured = voice && owner.voiceTarget == channel?.id
        ? owner.inspection
        : null;
    final tone = adminBusy
        ? null
        : adminError != null
        ? GcColors.dangerText
        : voice && measured?.phase != 'finalized'
        ? GcColors.textSecondary
        : GcColors.success;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          liveRegion: true,
          child: Text(
            adminBusy ? 'Выполняем действие…' : adminError ?? adminStatus!,
            style: TextStyle(color: tone),
          ),
        ),
        if (!adminBusy && measured != null && adminError == null)
          Text(
            'Проверено ${measured.checkedAt.toLocal().toString().split(".").first}',
          ),
      ],
    );
  }
}
