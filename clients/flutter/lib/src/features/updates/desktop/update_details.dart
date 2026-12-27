import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../model.dart';
import 'coordinator.dart';
import 'failure.dart';
import 'update_format.dart';
import 'update_presentation.dart';

class UpdateDetails extends StatefulWidget {
  const UpdateDetails({super.key, required this.info});
  final UpdatePresentation info;

  @override
  State<UpdateDetails> createState() => _UpdateDetailsState();
}

class _UpdateDetailsState extends State<UpdateDetails> {
  bool expanded = false;
  String? feedback;

  Future<void> _copy() async {
    final info = widget.info;
    try {
      final text = [info.installed, ...info.details].join('\n');
      await Clipboard.setData(ClipboardData(text: text));
      if (mounted) setState(() => feedback = 'Сведения скопированы');
    } catch (_) {
      if (mounted) setState(() => feedback = 'Не удалось скопировать сведения');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          expanded: expanded,
          child: TextButton.icon(
            onPressed: () => setState(() {
              expanded = !expanded;
              feedback = null;
            }),
            icon: Icon(expanded ? Icons.expand_less : Icons.expand_more),
            label: const Text('Подробности'),
          ),
        ),
        if (expanded) ...[
          for (final line in widget.info.details) Text(line),
          TextButton.icon(
            onPressed: _copy,
            icon: const Icon(Icons.copy_outlined, size: 18),
            label: const Text('Скопировать сведения'),
          ),
          if (feedback != null)
            Semantics(liveRegion: true, child: Text(feedback!)),
        ],
      ],
    );
  }
}

extension _DiagnosticFields on UpdatePresentation {
  List<String> get details {
    final selector = updates.identity.selector;
    final local = updates.identity.local;
    final artifact = desktop?.artifact;
    final target = updates.policy?.target;
    return [
      'Платформа: ${selector.platform} · ${selector.arch}',
      'Дистрибутив: ${selector.distribution} · Канал: ${selector.channel}',
      'Сборка: ${local.installedBuild ?? local.nativeBuild ?? 'неизвестна'}',
      'Релиз: ${local.releaseId.isEmpty ? 'неизвестен' : local.releaseId}',
      if (artifact != null && phase != DesktopUpdatePhase.completed)
        'Пакет: ${artifact.version} (${artifact.nativeBuild}) · ${artifact.releaseId}'
      else if (target != null && updates.result == UpdateResult.updateAvailable)
        'Целевой релиз: ${target.releaseId}',
      if (checked case final at?)
        'Проверено: ${checkedTime(at, detailed: true)}',
      if (phase == DesktopUpdatePhase.failed)
        'Код ошибки: ${desktopUpdateFailureCode(desktop?.failure)}'
      else if (checkFailed)
        'Код ошибки: check_unavailable'
      else if (updates.result == UpdateResult.identityConflict ||
          updates.result == UpdateResult.identityUnknown)
        'Код ошибки: ${updates.result!.wireName}',
    ];
  }
}
