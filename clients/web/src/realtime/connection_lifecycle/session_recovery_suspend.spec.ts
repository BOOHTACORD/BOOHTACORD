import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { useRealtimeStore, type RealtimeSocket } from '../realtime_store'

afterEach(() => vi.useRealTimers())

function socket(): RealtimeSocket {
  return { close: vi.fn(), onopen: null, onmessage: null, onerror: null, onclose: null }
}

function readyConnection(store: ReturnType<typeof useRealtimeStore>, checkSession: () => Promise<boolean>) {
  const ready: RealtimeSocket = { close: vi.fn(), onopen: null, onmessage: null, onerror: null, onclose: null }
  store.connect(vi.fn(), () => ready, 'ws://owned.test/api/v1/realtime', { checkSession, random: () => 0 })
  ready.onopen?.(new Event('open'))
  ready.onmessage?.(new MessageEvent('message', { data: JSON.stringify({
    event_id: '11111111-1111-4111-8111-111111111111',
    kind: 'connection.ready',
    occurred_at: '2026-11-21T00:00:00Z',
    payload: {},
  }) }))
  expect(store.state).toBe('CONNECTED')
  return ready
}

it('suspends the pending recovery check for a confirmed sign-out and resumes recovery after a refused sign-out', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const sockets: RealtimeSocket[] = []
  const signals: AbortSignal[] = []
  let held = true
  const checkSession = vi.fn((signal: AbortSignal) => {
    signals.push(signal)
    if (held) { held = false; return new Promise<boolean>(() => {}) }
    return Promise.resolve(true)
  })
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => { const next = socket(); sockets.push(next); return next }, 'ws://example.test', { checkSession, random: () => 0 })
  sockets[0].onerror?.(new Event('error'))
  expect(signals).toHaveLength(1)

  const resumeRecovery = store.suspendSessionCheck()
  expect(signals[0].aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(sockets).toHaveLength(1)

  resumeRecovery?.()
  await vi.advanceTimersByTimeAsync(2_000)
  expect(sockets).toHaveLength(2)
  expect(signals).toHaveLength(2)
  store.disconnect()
})

it('does not start a new recovery check while sign-out has suspended recovery', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const sockets: RealtimeSocket[] = []
  const signals: AbortSignal[] = []
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => { const next = socket(); sockets.push(next); return next }, 'ws://example.test', {
    checkSession: (signal: AbortSignal) => { signals.push(signal); return Promise.resolve(true) }, random: () => 0,
  })
  store.suspendSessionCheck()
  sockets[0].onerror?.(new Event('error'))
  await vi.advanceTimersByTimeAsync(30_000)
  expect(signals).toHaveLength(0)
  expect(sockets).toHaveLength(1)
  store.disconnect()
})

it('does not recheck an already healthy connection when a refused logout releases suspension', () => {
  setActivePinia(createPinia())
  const store = useRealtimeStore()
  const checkSession = vi.fn(async () => true)
  try {
    readyConnection(store, checkSession)
    const resumeRecovery = store.suspendSessionCheck()
    resumeRecovery?.()
    expect(checkSession).not.toHaveBeenCalled()
  } finally { store.disconnect() }
})

it('keeps the replacement logout suspension intact until its own release', () => {
  setActivePinia(createPinia())
  const store = useRealtimeStore()
  const originalCheck = vi.fn(async () => true)
  const replacementCheck = vi.fn(async () => true)
  try {
    readyConnection(store, originalCheck)
    const releaseOriginal = store.suspendSessionCheck()
    store.disconnect()
    const replacement = readyConnection(store, replacementCheck)
    const releaseReplacement = store.suspendSessionCheck()
    replacement.onerror?.(new Event('error'))
    expect(replacementCheck).not.toHaveBeenCalled()

    releaseOriginal?.()
    expect(replacementCheck).not.toHaveBeenCalled()

    releaseReplacement?.()
    expect(replacementCheck).toHaveBeenCalledOnce()
  } finally { store.disconnect() }
})