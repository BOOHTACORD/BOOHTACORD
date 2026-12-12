import { BasicTracerProvider } from '@opentelemetry/sdk-trace-base'
import { SessionProcessor } from '../../src/telemetry/export_session/processor'
import { TelemetrySession } from '../../src/telemetry/action_scope/session'

const session = new TelemetrySession()
const processor = new SessionProcessor(session)
const provider = new BasicTracerProvider({ spanProcessors: [processor] })
const tracer = provider.getTracer('telemetry-origin-fixture')

Object.assign(window, {
  __originTelemetry: {
    bind(binding: string): void {
      session.reset()
      session.bind(binding, '1')
    },
    enqueue(): void {
      tracer.startSpan('voice.join').end()
    },
    async flush() {
      await processor.forceFlush()
      return { ...processor.status }
    },
    async shutdown() {
      await provider.shutdown()
    },
  },
})
