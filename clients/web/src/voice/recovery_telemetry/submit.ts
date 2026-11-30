import { SpanKind, trace } from '@opentelemetry/api'
import type { RecoveryRecord } from './state'

export function reportRecovery(record: RecoveryRecord): void {
  const span = trace.getTracer('boohtacord/web').startSpan('voice.reconnect', { kind: SpanKind.CLIENT })
  span.setAttributes({
    'client.platform': 'web',
    'app.voice.recovery.event': record.event,
    'app.voice.recovery.reason': record.reason,
    'app.voice.recovery.attempt': record.attempt,
    'app.voice.recovery.duration_ms': record.durationMs,
    'app.voice.recovery.delay_ms': record.delayMs,
  })
  span.end()
}
