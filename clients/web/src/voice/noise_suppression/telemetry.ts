import { SpanKind, trace, type Tracer } from '@opentelemetry/api'
import type { RnnoiseCounters } from './diagnostics'
import type { NoiseSuppressionRuntimeState } from './types'

const reasons = new Set(['unsupported', 'sample-rate', 'asset-load', 'init-timeout', 'processor-error', 'overload', 'release-disabled'])
const counters = { processedFrames: 'noise.processed', fifoUnderruns: 'noise.underrun',
  fifoOverruns: 'noise.overrun', processorErrors: 'noise.processor_error' } as const

/** Local aggregate flags, bounded per adapter and outcome; never raw samples or device details. */
export function createRnnoiseTelemetry(tracer: Tracer = trace.getTracer('boohtacord/web'), now = () => performance.now()) {
  const last = new Map<string, number>()
  return (state: NoiseSuppressionRuntimeState & Partial<RnnoiseCounters>, override?: 'fallback_failed'): void => {
    const status = override ?? state.status
    if (status !== 'active' && status !== 'error' && status !== 'fallback' && status !== 'fallback_failed') return
    try {
      const time = now()
      if (!Number.isFinite(time) || time - (last.get(status) ?? -Infinity) < 10000) return
      last.set(status, time)
      const attrs: Record<string, string> = { 'noise.engine': 'rnnoise', 'noise.status': status }
      if (state.fallbackReason && reasons.has(state.fallbackReason)) attrs['noise.reason'] = state.fallbackReason
      for (const [source, target] of Object.entries(counters)) {
        const value = state[source as keyof RnnoiseCounters]
        if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) attrs[target] = value > 0 ? 'yes' : 'no'
      }
      const span = tracer.startSpan('voice.audio.sample', { kind: SpanKind.CLIENT })
      span.setAttributes(attrs)
      span.end()
    } catch { /* Observability must not affect audio processing. */ }
  }
}
