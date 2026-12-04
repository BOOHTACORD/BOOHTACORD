import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { trace } from '@opentelemetry/api'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { useRealtimeStore, type RealtimeSocket } from './realtime_store'

afterEach(() => { trace.disable(); vi.useRealTimers() })

it('groups reconnect attempts into the same flow until ready', async () => {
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
  ready(sockets[0]); sockets[0].onerror?.({} as Event)
  await vi.advanceTimersByTimeAsync(1000)
  sockets[1].onerror?.({} as Event)
  await vi.advanceTimersByTimeAsync(2000)
  expect(sockets).toHaveLength(3)
  ready(sockets[2])
  const attempts = exporter.getFinishedSpans().filter(span => span.name === 'realtime.reconnect' && span.attributes['app.flow.record'] === 'terminal')
  expect(attempts.map(span => span.attributes['app.flow.outcome'])).toEqual(['failed', 'success'])
  expect(attempts.map(span => span.attributes['app.flow.attempt'])).toEqual([1, 2])
  expect(attempts[0].attributes['app.flow.id']).toBe(attempts[1].attributes['app.flow.id'])
  store.disconnect(); await provider.shutdown()
})

it('reports a manual reconnect of a ready socket as a reconnect', async () => {
  setActivePinia(createPinia())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const sockets: RealtimeSocket[] = []
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => {
    const socket: RealtimeSocket = { close: vi.fn(), onclose: null, onerror: null, onmessage: null, onopen: null }
    sockets.push(socket); return socket
  }, 'ws://example.test')
  sockets[0].onmessage?.({ data: JSON.stringify({ event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {} }) } as MessageEvent)
  store.reconnect()
  sockets[1].onmessage?.({ data: JSON.stringify({ event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {} }) } as MessageEvent)
  const attempt = exporter.getFinishedSpans().find(span => span.name === 'realtime.reconnect' && span.attributes['app.flow.record'] === 'terminal')
  expect(attempt?.attributes['app.flow.outcome']).toBe('success')
  expect(attempt?.attributes['app.realtime.trigger']).toBe('manual_reconnect')
  store.disconnect(); await provider.shutdown()
})
