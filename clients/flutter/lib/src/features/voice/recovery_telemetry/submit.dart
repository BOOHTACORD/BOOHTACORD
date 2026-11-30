import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:flutter/foundation.dart';

import '../../../services/client_telemetry.dart';

void reportRecovery(Map<String, Object> record) {
  final platform = kIsWeb ? 'web' : defaultTargetPlatform.name.toLowerCase();
  if (!ClientTelemetry.enabled ||
      !{'web', 'android', 'ios', 'windows', 'macos'}.contains(platform)) {
    return;
  }
  final span = OTel.tracer().startSpan(
    'voice.reconnect',
    kind: SpanKind.client,
  );
  span.setStringAttribute('client.platform', platform);
  span.setStringAttribute(
    'app.voice.recovery.event',
    record['event'] as String,
  );
  span.setStringAttribute(
    'app.voice.recovery.reason',
    record['reason'] as String,
  );
  span.setIntAttribute('app.voice.recovery.attempt', record['attempt'] as int);
  span.setIntAttribute(
    'app.voice.recovery.duration_ms',
    record['duration_ms'] as int,
  );
  span.setIntAttribute(
    'app.voice.recovery.delay_ms',
    record['delay_ms'] as int,
  );
  span.end();
}
