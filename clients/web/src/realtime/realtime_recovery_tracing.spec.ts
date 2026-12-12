import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { trace } from '@opentelemetry/api'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'

import { useRealtimeStore, type RealtimeSocket } from './realtime_store'

afterEach(() => { trace.disable(); vi.useRealTimers() })

it('preserves the reason a previously ready socket needed recovery', async () => {
  vi.useFakeTimers(); setActivePinia(createPinia())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const sockets: RealtimeSocket[] = []
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => {
    const socket: RealtimeSocket = { close: vi.fn(), onclose: null, onerror: null, onmessage: null, onopen: null }
    sockets.push(socket); return socket
  }, 'ws://example.test', { checkSession: async () => true, random: () => 0 })
  const ready = (socket: RealtimeSocket) => socket.onmessage?.({ data: JSON.stringify({
    event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {},
  }) } as MessageEvent)
  ready(sockets[0])
  sockets[0].onerror?.({} as Event)
  await vi.advanceTimersByTimeAsync(1_000)
  expect(sockets).toHaveLength(2)
  ready(sockets[1])
  const recovery = exporter.getFinishedSpans().find(span => span.name === 'realtime.reconnect' && span.attributes['app.flow.record'] === 'terminal')
  expect(recovery?.attributes['app.flow.outcome']).toBe('success')
  expect(recovery?.attributes['app.realtime.trigger']).toBe('socket_error')
  store.disconnect(); await provider.shutdown()
})

it('distinguishes heartbeat silence from a socket error on recovery', async () => {
  vi.useFakeTimers(); setActivePinia(createPinia())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const sockets: RealtimeSocket[] = []
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => {
    const socket: RealtimeSocket = { protocol: 'boohtacord.heartbeat.v1', close: vi.fn(), onclose: null, onerror: null, onmessage: null, onopen: null }
    sockets.push(socket); return socket
  }, 'ws://example.test', { checkSession: async () => true, random: () => 0 })
  const ready = (socket: RealtimeSocket) => socket.onmessage?.({ data: JSON.stringify({
    event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {},
  }) } as MessageEvent)
  ready(sockets[0])
  await vi.advanceTimersByTimeAsync(46_000)
  expect(sockets).toHaveLength(2)
  ready(sockets[1])
  const recovery = exporter.getFinishedSpans().find(span => span.name === 'realtime.reconnect' && span.attributes['app.flow.record'] === 'terminal')
  expect(recovery?.attributes['app.flow.outcome']).toBe('success')
  expect(recovery?.attributes['app.realtime.trigger']).toBe('heartbeat_silence')
  store.disconnect(); await provider.shutdown()
})

it('ends a malformed unready attempt without leaving an orphaned flow', async () => {
  setActivePinia(createPinia())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const socket: RealtimeSocket = { close: vi.fn(), onclose: null, onerror: null, onmessage: null, onopen: null }
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => socket, 'ws://example.test', { checkSession: async () => true })
  socket.onmessage?.({ data: '{' } as MessageEvent)
  const terminals = exporter.getFinishedSpans().filter(span => span.attributes['app.flow.record'] === 'terminal')
  expect(terminals).toHaveLength(1)
  expect(terminals[0].attributes['app.flow.outcome']).toBe('failed')
  expect(terminals[0].attributes['app.flow.reason']).toBe('malformed_envelope')
  store.disconnect(); await provider.shutdown()
})
