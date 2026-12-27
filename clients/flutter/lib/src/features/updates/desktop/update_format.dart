String _two(int value) => value.toString().padLeft(2, '0');

String checkedTime(DateTime instant, {bool detailed = false}) {
  final date = instant.toLocal();
  final day = '${_two(date.day)}.${_two(date.month)}.${date.year}';
  final short = '$day, ${_two(date.hour)}:${_two(date.minute)}';
  if (!detailed) return short;
  final minutes = date.timeZoneOffset.inMinutes;
  final sign = minutes < 0 ? '-' : '+';
  final offset = '${_two(minutes.abs() ~/ 60)}:${_two(minutes.abs() % 60)}';
  return '$short:${_two(date.second)} UTC$sign$offset';
}

String _decimal(num value) => value.toStringAsFixed(1).replaceFirst('.', ',');

({String label, double? progress}) downloadDisplay(int received, int total) {
  final bytes = received < 0 ? 0 : received;
  final magnitude = total > 0 ? total : bytes;
  // Do not round tiny nonzero package sizes down to a zero denominator.
  final (divisor, suffix) = switch (magnitude) {
    >= 1073741824 => (1073741824, 'ГБ'),
    >= 1048576 => (1048576, 'МБ'),
    >= 1024 => (1024, 'КБ'),
    _ => (1, 'Б'),
  };
  String size(int count) => divisor == 1 ? '$count' : _decimal(count / divisor);
  if (total <= 0) {
    return (label: 'Загружено ${size(bytes)} $suffix', progress: null);
  }
  return (
    label: 'Загружено ${size(bytes)} / ${size(total)} $suffix',
    progress: (bytes / total).clamp(0.0, 1.0),
  );
}
