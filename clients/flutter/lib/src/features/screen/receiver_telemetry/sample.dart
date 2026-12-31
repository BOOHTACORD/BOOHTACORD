import 'dart:convert';

import '../../realtime/lifecycle/event_validation/new_envelope.dart';
import '../../realtime/lifecycle/event_validation/roster_payload.dart';

import 'fields.dart';
export 'fields.dart' show Json;

typedef SenderScope = (String, String, int);
typedef SenderSample = ({
  SenderScope scope,
  int sequence,
  DateTime received,
  int age,
  num? capture,
  num? captureWidth,
  num? captureHeight,
  String captureAvailability,
  num? sent,
  int? windowMs,
  num? encode,
  num? bitrate,
  String? reason,
});

final _lease = RegExp(
  r'^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',
  caseSensitive: false,
);
final _session = RegExp(r'^[A-Za-z0-9_-]{1,256}$');

SenderSample? parseSenderSample(Json source) {
  if (source['kind'] != 'screen_telemetry.updated' ||
      !validNewRealtimeEnvelope(source)) {
    return null;
  }
  final payload = source['payload'] as Json;
  if (!exactFields(payload, {
        'owner_lease_id',
        'server_received_at',
        'envelope',
      }) ||
      utf8.encode(jsonEncode(payload)).length > 2048) {
    return null;
  }
  final lease = payload['owner_lease_id'],
      timestamp = payload['server_received_at'];
  if (lease is! String ||
      !_lease.hasMatch(lease) ||
      !validRealtimeTimestamp(timestamp)) {
    return null;
  }
  final received = DateTime.parse(timestamp);
  final occurred = DateTime.parse(source['occurred_at']);
  if (received.isAfter(occurred)) return null;
  final e = payload['envelope'];
  if (e is! Json ||
      !exactFields(e, {
        'schema_version',
        'media_session_id',
        'publication_generation',
        'platform',
        'client_kind',
        'capability_version',
        'sequence',
        'capture',
        'encode',
        'transport',
        if (e.containsKey('sender_sample_age_ms')) 'sender_sample_age_ms',
        if (e.containsKey('stats_window_ms')) 'stats_window_ms',
      })) {
    return null;
  }
  final platform = e['platform'], id = e['media_session_id'];
  final age = e.containsKey('sender_sample_age_ms')
      ? e['sender_sample_age_ms']
      : 0;
  if (e['schema_version'] != 1 ||
      !validInteger(e['capability_version'], 16) ||
      id is! String ||
      !_session.hasMatch(id) ||
      !validInteger(e['publication_generation'], 9007199254740991) ||
      !validInteger(e['sequence'], 9007199254740991) ||
      !validInteger(age, 15000, 0) ||
      (e.containsKey('stats_window_ms') &&
          !validInteger(e['stats_window_ms'], 10000)) ||
      !const {'web', 'macos', 'windows', 'ios', 'android'}.contains(platform) ||
      e['client_kind'] != (platform == 'web' ? 'web' : 'flutter')) {
    return null;
  }
  final c = e['capture'], v = e['encode'], t = e['transport'];
  if (!exactFields(c, {'width', 'height', 'fps'}) ||
      v is! Json ||
      !exactFields(v, {
        'fps',
        'bitrate_bps',
        if (v.containsKey('sent_fps')) 'sent_fps',
      }) ||
      !exactFields(t, {
        'packet_loss_percent',
        'rtt_ms',
        'quality_limitation_reason',
      })) {
    return null;
  }
  try {
    metricValue(t['packet_loss_percent'], 100);
    metricValue(t['rtt_ms'], 60000);
    return (
      scope: (lease.toLowerCase(), id, e['publication_generation'] as int),
      sequence: e['sequence'] as int,
      received: received,
      age: (age as int) + occurred.difference(received).inMilliseconds,
      windowMs: e['stats_window_ms'] as int?,
      captureWidth:
          metricValue(c['width'], 16384, min: 1, integer: true) as num?,
      captureHeight:
          metricValue(c['height'], 16384, min: 1, integer: true) as num?,
      capture: metricValue(c['fps'], 240) as num?,
      captureAvailability: c['fps']['availability'] as String,
      sent: v.containsKey('sent_fps')
          ? metricValue(v['sent_fps'], 240) as num?
          : null,
      encode: metricValue(v['fps'], 240) as num?,
      bitrate: metricValue(v['bitrate_bps'], 100000000, integer: true) as num?,
      reason: metricValue(
        t['quality_limitation_reason'],
        0,
        reason: true,
      ) as String?,
    );
  } on FormatException {
    return null;
  }
}
