part of '../screen_receiver_diagnostics.dart';

String _requestedCapture(String? profileId) {
  final profile = RegExp(r'^P(720|1080|1440)_(15|30|60)$')
      .firstMatch(profileId ?? '');
  if (profile == null) return 'Нет данных';
  final height = int.parse(profile[1]!);
  return '${height * 16 ~/ 9} × $height · ${profile[2]} FPS';
}

String _measuredCapture(num? width, num? height, num? fps) {
  if (fps == null) return 'Нет данных';
  final rate = _formatMetric(fps.toDouble(), 'FPS').replaceAll('.', ',');
  if (width == null || height == null) return 'Нет данных · $rate';
  return '${width.toInt()} × ${height.toInt()} · $rate';
}

List<Widget> _frameRows({
  required String? requested,
  required bool local,
  required ScreenShareSenderReport? report,
  required SelectedSenderMeasurements remote,
  required ScreenReceiverMetrics? receiver,
}) {
  final sample = remote.sample;
  String rate(double? here, num? there) => local
      ? _formatMetric(here, 'FPS')
      : there == null
      ? 'Нет данных'
      : '${there.toStringAsFixed(1)} FPS';
  return [
    _DiagnosticRow(
      label: 'Требуемый захват',
      value: _requestedCapture(requested),
    ),
    _DiagnosticRow(
      label: 'Фактический захват',
      value: _measuredCapture(
        local ? report?.captureWidth : sample?.captureWidth,
        local ? report?.captureHeight : sample?.captureHeight,
        local ? report?.capturedFps : sample?.capture,
      ),
    ),
    _DiagnosticRow(
      label: 'Кодируется',
      value: rate(report?.encodedFps, sample?.encode),
    ),
    _DiagnosticRow(
      label: 'Отправлено',
      value: rate(report?.sentFps, sample?.sent),
    ),
    if (!local) ...[
      _DiagnosticRow(
        label: 'Получено кадров',
        value: _formatMetric(receiver?.receivedFps, 'FPS'),
      ),
      _DiagnosticRow(
        label: 'Декодировано',
        value: _formatMetric(receiver?.decodedFps, 'FPS'),
      ),
      _DiagnosticRow(
        label: 'Показано',
        value: _formatMetric(receiver?.presentedFps, 'FPS'),
      ),
    ],
  ];
}

List<Widget> _measurementDetails({
  required bool local,
  required ScreenShareSenderReport? report,
  required int? localAge,
  required bool expired,
  required SelectedSenderMeasurements remote,
  required ScreenReceiverMetrics? receiver,
}) {
  final sample = remote.sample;
  final window = local ? report?.statsWindowMs : sample?.windowMs;
  final age = local ? localAge : remote.ageMs;
  final missing = local ? report?.capturedFps == null : sample?.capture == null;
  final reason = (local ? expired : remote.expired)
      ? 'Замер устарел'
      : switch (sample?.captureAvailability) {
          'configured_only' => 'Переданы только настройки',
          'stale' => 'Замер устарел',
          'unsupported' => 'Счётчик не поддерживается',
          'permission_denied' => 'Нет разрешения',
          _ when age == null => 'Нет свежего замера',
          _ => 'Нет сравнимых счётчиков источника',
        };
  return [
    _DiagnosticRow(
      label: 'Возраст замера отправителя',
      value: age == null ? 'Нет данных' : '$age мс',
    ),
    _DiagnosticRow(
      label: 'Окно отправителя',
      value: window == null ? 'Нет данных' : '$window мс',
    ),
    if (missing) _DiagnosticRow(label: 'Данные захвата', value: reason),
    if (age != null && (local ? report?.sentFps : sample?.sent) == null)
      const _DiagnosticRow(
        label: 'Данные отправки',
        value: 'Счётчик отправки недоступен',
      ),
    if (!local)
      _DiagnosticRow(
        label: 'Окно приёмника',
        value: _formatMetric(receiver?.statsWindowMs, 'мс'),
      ),
    if (!local && receiver?.presentedFps == null)
      const _DiagnosticRow(
        label: 'Данные показа',
        value: 'Система не сообщает вывод кадров на экран',
      ),
  ];
}
