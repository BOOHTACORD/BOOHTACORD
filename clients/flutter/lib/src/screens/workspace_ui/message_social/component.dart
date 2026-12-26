import 'package:flutter/material.dart';

import '../../../core/http/transport.dart';
import '../../../features/conversation/reactions/model.dart';
import 'controller.dart';
import 'toolbar.dart';
import 'commands.dart';

class MessageSocialControls extends StatefulWidget {
  const MessageSocialControls({
    super.key,
    required this.transport,
    required this.direct,
    required this.conversation,
    required this.message,
    this.child,
    this.menu,
    this.onReply,
    this.revision = 0,
  }) : assert((menu == null) == (child == null));
  final Widget? child, menu;
  final VoidCallback? onReply;
  final int revision;
  final ApiTransport transport;
  final bool direct;
  final String conversation, message;
  @override
  State<MessageSocialControls> createState() => MessageSocialControlsState();
}

class MessageSocialControlsState extends State<MessageSocialControls> {
  MessageSocialController? owner;
  void start() {
    if (!socialUuid(widget.conversation) || !socialUuid(widget.message)) return;
    owner = MessageSocialController(
      widget.transport,
      widget.direct,
      widget.conversation,
      widget.message,
    );
    owner!.load();
  }

  @override
  void initState() {
    super.initState();
    start();
  }

  @override
  void didUpdateWidget(covariant MessageSocialControls oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.transport != widget.transport ||
        oldWidget.direct != widget.direct ||
        oldWidget.conversation != widget.conversation ||
        oldWidget.message != widget.message) {
      owner?.dispose();
      owner = null;
      start();
    }
  }

  @override
  void dispose() {
    owner?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final value = owner;
    if (value == null) return content(null);
    return AnimatedBuilder(
      animation: value,
      builder: (_, _) => content(value.active ? value : null),
    );
  }

  Widget content(MessageSocialController? value) {
    if (widget.child == null) {
      return value == null ? const SizedBox.shrink() : reactions(value, true);
    }
    return MessageToolbar(
      key: ValueKey((
        widget.transport,
        widget.direct,
        widget.conversation,
        widget.message,
      )),
      revision: widget.revision,
      onReply: widget.onReply,
      menu: widget.menu!,
      onPin:
          value != null &&
              !widget.direct &&
              value.canPin &&
              !value.busy &&
              !value.loading &&
              value.error == null
          ? value.pin
          : null,
      reactions: value == null ? null : (picker) => reactions(value, picker),
      child: widget.child!,
    );
  }

  Widget reactions(MessageSocialController value, bool picker) => Wrap(
    spacing: 4,
    runSpacing: 4,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      for (final emoji in reactionEmojis)
        if (picker ||
            (!value.loading && value.error == null && value.count(emoji) > 0))
          Semantics(
            label: 'Реакция $emoji',
            button: true,
            toggled: value.mine(emoji),
            child: TextButton(
              autofocus: picker && emoji == reactionEmojis.first,
              key: ValueKey('reaction:$emoji'),
              onPressed: value.loading || value.busy || value.error != null
                  ? null
                  : () => value.toggle(emoji),
              style: TextButton.styleFrom(
                minimumSize: const Size(44, 44),
                backgroundColor: value.mine(emoji)
                    ? Theme.of(context).colorScheme.primaryContainer
                    : null,
              ),
              child: Text(
                '$emoji${!value.loading && value.error == null && value.count(emoji) > 0 ? ' ${value.count(emoji)}' : ''}',
              ),
            ),
          ),
      if (widget.child == null &&
          value.canPin &&
          !widget.direct &&
          !value.loading &&
          value.error == null)
        TextButton(
          onPressed: value.busy ? null : value.pin,
          child: const Text('Закрепить сообщение'),
        ),
      if (picker && value.loading) const Text('Загрузка реакций…'),
      if (picker && value.busy) const Text('Обновляем реакции…'),
      if (value.notice != null) Text(value.notice!),
      if (value.error != null) ...[
        Text(value.error!),
        TextButton(
          onPressed: value.busy || value.loading ? null : value.load,
          child: const Text('Обновить реакции'),
        ),
      ],
    ],
  );
}
