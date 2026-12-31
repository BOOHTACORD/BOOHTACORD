import 'package:flutter/material.dart';

import 'update_format.dart';

class DesktopDownloadProgress extends StatelessWidget {
  const DesktopDownloadProgress({
    super.key,
    required this.received,
    required this.total,
  });
  final int received, total;

  @override
  Widget build(BuildContext context) {
    final display = downloadDisplay(received, total);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        ExcludeSemantics(
          child: LinearProgressIndicator(value: display.progress),
        ),
        Wrap(
          spacing: 8,
          children: [
            Text(display.label),
            if (total > 0) Text('${received.clamp(0, total) * 100 ~/ total}%'),
          ],
        ),
      ],
    );
  }
}
