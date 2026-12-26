import 'package:flutter/material.dart';

import '../../../models.dart';

class DeliveryStatus extends StatelessWidget {
  const DeliveryStatus({
    super.key,
    required this.status,
    this.attachments = const [],
    this.retryBlocked = false,
    this.onRetry,
    this.onDiscard,
  });
  final MessageSendStatus? status;
  final bool retryBlocked;
  final List<MessageAttachment> attachments;
  final VoidCallback? onRetry, onDiscard;
  @override
  Widget build(BuildContext context) {
    if (status == null) return const SizedBox.shrink();
    final files = [
      for (final file in attachments)
        Text(file.originalName, overflow: TextOverflow.ellipsis),
    ];
    if (status != MessageSendStatus.failed) {
      return Semantics(
        liveRegion: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ...files,
            Text(switch (status) {
              MessageSendStatus.queued => 'В очереди',
              MessageSendStatus.checking => 'Проверяем доставку…',
              _ => 'Отправляется…',
            }),
          ],
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ...files,
        Semantics(liveRegion: true, child: const Text('Не отправлено')),
        Wrap(
          spacing: 8,
          children: [
            TextButton(
              onPressed: retryBlocked ? null : onRetry,
              child: const Text('Повторить отправку'),
            ),
            TextButton(
              onPressed: onDiscard,
              child: const Text('Убрать из очереди'),
            ),
          ],
        ),
        if (retryBlocked)
          const Text('Исправьте сообщение или доступ перед новой отправкой.'),
      ],
    );
  }
}
