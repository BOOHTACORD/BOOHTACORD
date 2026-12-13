import { describe, expect, it } from 'vitest'
import { InMemorySpanExporter, SimpleSpanProcessor, BasicTracerProvider } from '@opentelemetry/sdk-trace-base'
import { ZoneContextManager } from '@opentelemetry/context-zone'
import { context } from '@opentelemetry/api'
import { traceOperation, type FlowRetryOwner } from './client_tracing'
import { activeAction } from './action_scope/scope'

describe('voice handoff tracing', () => {
  it('correlates an explicit transfer retry as two bounded voice.join attempts under one flow', async () => {
    context.setGlobalContextManager(new ZoneContextManager().enable())
    const exporter = new InMemorySpanExporter()
    const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
    const tracer = provider.getTracer('test')
    const owner: FlowRetryOwner = {}
    try {
      await expect(traceOperation(tracer, 'voice.join', async () => {
        activeAction()?.step('lease')
        throw Object.assign(new Error('ACTIVE_VOICE_LEASE'), { status: 409 })
      }, owner)).rejects.toThrow('ACTIVE_VOICE_LEASE')
      await traceOperation(tracer, 'voice.join', async () => {
        activeAction()?.step('lease')
        activeAction()?.step('ready')
      }, owner)
      const terminals = exporter.getFinishedSpans().filter(span => span.name === 'voice.join' && span.attributes['app.flow.record'] === 'terminal')
      expect(terminals).toHaveLength(2)
      expect(terminals[0].attributes['app.flow.id']).toBe(terminals[1].attributes['app.flow.id'])
      expect(terminals.map(span => span.attributes['app.flow.attempt'])).toEqual([1, 2])
      expect(terminals[0].attributes['app.flow.stage']).toBe('lease')
      expect(terminals[0].attributes['app.flow.outcome']).toBe('rejected')
      expect(terminals[0].attributes['app.flow.reason']).toBe('conflict')
      expect(terminals[1].attributes['app.flow.stage']).toBe('ready')
      expect(terminals[1].attributes['app.flow.outcome']).toBe('success')
      expect(terminals[1].attributes['app.flow.reason']).toBe('none')
      const visible = JSON.stringify(exporter.getFinishedSpans().map(span => ({ name: span.name, attributes: span.attributes, status: span.status, events: span.events })))
      expect(visible).not.toContain('ACTIVE_VOICE_LEASE')
    } finally {
      await provider.shutdown()
      context.disable()
    }
  })
})
