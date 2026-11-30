import { trace } from '@opentelemetry/api'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { expect, it } from 'vitest'
import { reportRecovery } from './submit'

it('exports a short span containing only bounded recovery dimensions', async () => {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  try {
    reportRecovery({ event: 'retry', reason: 'network', attempt: 5, durationMs: 901000, delayMs: 24000 })
    const [span] = exporter.getFinishedSpans()
    expect(span?.name).toBe('voice.reconnect')
    expect(span?.attributes).toEqual({ 'client.platform': 'web', 'app.voice.recovery.event': 'retry',
      'app.voice.recovery.reason': 'network', 'app.voice.recovery.attempt': 5,
      'app.voice.recovery.duration_ms': 901000, 'app.voice.recovery.delay_ms': 24000 })
  } finally { trace.disable(); await provider.shutdown() }
})
