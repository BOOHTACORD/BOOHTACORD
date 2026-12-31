import 'dart:convert';

const lease = '11111111-1111-4111-8111-111111111111';
const at = '2026-12-27T12:15:10.000Z';
const missing = {'availability': 'not_exposed', 'provenance': 'unavailable'};
Map<String, Object> measured(Object v) => {
  'availability': 'measured',
  'provenance': 'sender_measured',
  'value': v,
};

String event({
  String owner = lease,
  int sequence = 1,
  num fps = 35.2,
  int generation = 4,
  String session = 'session-a',
  int age = 0,
  String received = at,
  String occurred = at,
  bool extra = false,
  num? captured,
  num? sent,
  num? window,
}) => jsonEncode({
  'kind': 'screen_telemetry.updated',
  'event_id': lease,
  'occurred_at': occurred,
  'payload': {
    'owner_lease_id': owner,
    'server_received_at': received,
    'envelope': {
      'schema_version': 1,
      'capability_version': 1,
      'sequence': sequence,
      'media_session_id': session,
      'publication_generation': generation,
      'platform': 'windows',
      'client_kind': 'flutter',
      'sender_sample_age_ms': age,
      'stats_window_ms': ?window,
      'capture': {
        'width': measured(1920),
        'height': measured(1080),
        'fps': captured != null
            ? measured(captured)
            : {
                'availability': 'configured_only',
                'provenance': 'configured',
                'value': 60,
              },
      },
      'encode': {
        'fps': measured(fps),
        'bitrate_bps': measured(7353400),
        if (sent != null) 'sent_fps': measured(sent),
      },
      'transport': {
        'quality_limitation_reason': measured('cpu'),
        'rtt_ms': missing,
        'packet_loss_percent': missing,
      },
      if (extra) 'other': true,
    },
  },
});
