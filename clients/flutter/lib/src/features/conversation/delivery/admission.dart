import '../lifecycle/controller.dart';

extension OutboxAdmission on ConversationController {
  bool canSend(String owner, String body, List<MessageAttachment> files) {
    final active = admission();
    if (!active() ||
        !isReady() ||
        owner.isEmpty ||
        owner != user?.accountId ||
        (body.isEmpty && files.isEmpty) ||
        body.runes.length > 8000 ||
        files.length > 10) {
      return false;
    }
    final ids = files.map((row) => row.id).toSet();
    if (ids.length != files.length || ids.contains('')) return false;
    if (ids.isEmpty) return true;
    bool duplicate(MessageAttachment file) => ids.contains(file.id);
    return !pendingTextSends.values.any(
          (row) => row.attachments.any(duplicate),
        ) &&
        !pendingDirectSends.values.any((row) => row.attachments.any(duplicate));
  }

  bool textAvailable(String id) {
    final topology = workspace.topology;
    return topology == null ||
        topology.categories
            .expand((category) => category.channels)
            .any(
              (channel) => channel.id == id && channel.kind == ChannelKind.text,
            );
  }
}
