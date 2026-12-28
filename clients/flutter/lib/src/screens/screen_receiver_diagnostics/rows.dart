part of '../screen_receiver_diagnostics.dart';

class _DiagnosticRow extends StatelessWidget {
  const _DiagnosticRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: const TextStyle(
              color: GcColors.muted,
              fontSize: 12,
              height: 1.3,
            ),
          ),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: const TextStyle(
              color: GcColors.textSecondary,
              fontSize: 12,
              height: 1.3,
            ),
          ),
        ),
      ],
    ),
  );
}

List<Widget> _senderRows(ScreenShareSenderReport? report) => [
  _DiagnosticRow(
    label: 'Отправляется',
    value: report?.frameWidth == null || report?.frameHeight == null
        ? 'Нет данных'
        : '${report!.frameWidth} × ${report.frameHeight}',
  ),
  _DiagnosticRow(
    label: 'Кодируется',
    value: _formatMetric(report?.encodedFps, 'FPS'),
  ),
  _DiagnosticRow(
    label: 'Отправлено',
    value: _formatMetric(report?.bitrateKbps, 'кбит/с'),
  ),
  _DiagnosticRow(
    label: 'RTT',
    value: _formatMetric(report?.roundTripTimeMs, 'мс'),
  ),
];

String _formatResolution(ScreenReceiverSnapshot? sample) {
  if (sample == null ||
      !_finiteNonNegative(sample.frameWidth) ||
      !_finiteNonNegative(sample.frameHeight)) {
    return 'Нет данных';
  }
  final fps = _finiteNonNegative(sample.framesPerSecond)
      ? ' · ${sample.framesPerSecond!.round()} FPS'
      : '';
  return '${sample.frameWidth!.round()} × ${sample.frameHeight!.round()}$fps';
}

String _formatMetric(double? value, [String unit = '']) {
  if (!_finiteNonNegative(value)) return 'Нет данных';
  final rendered = value! % 1 == 0
      ? value.toInt().toString()
      : value.toStringAsFixed(1);
  return unit.isEmpty ? rendered : '$rendered $unit';
}

String _formatTime(DateTime dateTime) =>
    '${dateTime.hour.toString().padLeft(2, '0')}:${dateTime.minute.toString().padLeft(2, '0')}:${dateTime.second.toString().padLeft(2, '0')}';

String? _boundedReceiverDetail(String? value) {
  final normalized = value?.trim().replaceAll(
    RegExp(r'[\u0000-\u001f\u007f]'),
    '',
  );
  if (normalized == null || normalized.isEmpty) return null;
  return normalized.length <= 64
      ? normalized
      : '${normalized.substring(0, 61)}…';
}

bool _finiteNonNegative(double? value) =>
    value != null && value.isFinite && value >= 0;
