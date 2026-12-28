typedef Json = Map<String, dynamic>;

bool exactFields(dynamic map, Set<String> keys) =>
    map is Json && map.length == keys.length && keys.every(map.containsKey);
bool validInteger(dynamic v, int max, [int min = 1]) =>
    v is int && v >= min && v <= max;

Object? metricValue(
  dynamic field,
  num max, {
  int min = 0,
  bool integer = false,
  bool reason = false,
}) {
  if (field is! Json) throw const FormatException();
  final availability = field['availability'];
  final provenance = field['provenance'];
  if (field.length == 2 &&
      provenance == 'unavailable' &&
      const {
        'unsupported',
        'not_exposed',
        'permission_denied',
        'not_applicable',
        'stale',
      }.contains(availability)) {
    return null;
  }
  if (!exactFields(field, {'availability', 'provenance', 'value'})) {
    throw const FormatException();
  }
  final value = field['value'];
  final measured =
      availability == 'measured' && provenance == 'sender_measured';
  if (reason) {
    if (measured &&
        const {'none', 'bandwidth', 'cpu', 'encoder'}.contains(value)) {
      return value;
    }
    throw const FormatException();
  }
  if (value is! num ||
      !value.isFinite ||
      value < min ||
      value > max ||
      (integer && value != value.truncate())) {
    throw const FormatException();
  }
  if (measured) return value;
  if (availability == 'configured_only' && provenance == 'configured') {
    return null;
  }
  throw const FormatException();
}
