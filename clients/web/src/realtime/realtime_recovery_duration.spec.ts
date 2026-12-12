import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { trace } from '@opentelemetry/api'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { useRealtimeStore, type RealtimeSocket } from './realtime_store'

afterEach(() => { trace.disable(); vi.useRealTimers() })

it('records time from a ready socket disruption until the next ready', async () => {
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
  await vi.advanceTimersByTimeAsync(1_250)
  expect(sockets).toHaveLength(2)
  ready(sockets[1])
  const terminals = exporter.getFinishedSpans().filter(s => s.attributes['app.flow.record'] === 'terminal')
  const first = terminals.find(s => s.name === 'realtime.connect')!
  const recovery = terminals.find(s => s.name === 'realtime.reconnect')!
  expect(first.attributes['app.realtime.recovery.duration_ms']).toBeUndefined()
  expect(recovery.attributes['app.flow.outcome']).toBe('success')
  expect(recovery.attributes['app.realtime.recovery.duration_ms']).toBe(1_250)
  store.disconnect(); await provider.shutdown()
})

it('keeps elapsed time across failed attempts and clears it on a new session', async () => {
  vi.useFakeTimers(); setActivePinia(createPinia())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const sockets: RealtimeSocket[] = [], store = useRealtimeStore()
  const factory = () => { const socket: RealtimeSocket = { close: vi.fn(), onclose: null, onerror: null, onmessage: null, onopen: null }; sockets.push(socket); return socket }
  const ready = (socket: RealtimeSocket) => socket.onmessage?.({ data: JSON.stringify({ event_id: 'ready', kind: 'connection.ready', occurred_at: new Date().toISOString(), payload: {} }) } as MessageEvent)
  store.connect(vi.fn(), factory, 'ws://example.test', { checkSession: async () => true, random: () => 0 })
  ready(sockets[0]); sockets[0].onerror?.({} as Event); await vi.advanceTimersByTimeAsync(1_000)
  sockets[1].onerror?.({} as Event); await vi.advanceTimersByTimeAsync(2_000); ready(sockets[2])
  const recovery = exporter.getFinishedSpans().filter(s => s.name === 'realtime.reconnect' && s.attributes['app.flow.record'] === 'terminal')
  expect(recovery.map(s => s.attributes['app.flow.outcome'])).toEqual(['failed', 'success'])
  expect(recovery[0].attributes['app.realtime.recovery.duration_ms']).toBeUndefined()
  expect(recovery[1].attributes['app.realtime.recovery.duration_ms']).toBe(3_000)
  store.disconnect(); store.connect(vi.fn(), factory, 'ws://example.test'); ready(sockets[3])
  const fresh = exporter.getFinishedSpans().filter(s => s.name === 'realtime.connect' && s.attributes['app.flow.record'] === 'terminal').at(-1)!
  expect(fresh.attributes['app.realtime.recovery.duration_ms']).toBeUndefined()
  store.disconnect(); await provider.shutdown()
})
