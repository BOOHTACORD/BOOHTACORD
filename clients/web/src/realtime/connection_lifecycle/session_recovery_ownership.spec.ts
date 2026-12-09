import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { ActionScope } from '../../telemetry/action_scope/scope'
import { useRealtimeStore, type RealtimeSocket } from '../realtime_store'
import { createSessionRecovery } from './session_recovery'

function connect(checkSession: (signal: AbortSignal) => Promise<boolean>) {
  setActivePinia(createPinia())
  const sockets: RealtimeSocket[] = []
  const store = useRealtimeStore()
  store.connect(vi.fn(), () => {
    const socket = { close: vi.fn(), onopen: null, onmessage: null, onerror: null, onclose: null }
    sockets.push(socket)
    return socket
  }, 'ws://owned.test/api/v1/realtime', { checkSession, random: () => 0 })
  return { store, sockets }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('holds an already scheduled automatic retry while logout revocation is pending', async () => {
  vi.useFakeTimers()
  const checkSession = vi.fn(async () => true)
  const { store, sockets } = connect(checkSession)
  try {
    sockets[0].onerror?.(new Event('error'))
    await vi.advanceTimersByTimeAsync(0)
    expect(checkSession).toHaveBeenCalledTimes(1)

    const release = store.suspendSessionCheck()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(sockets).toHaveLength(1)

    release?.()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(sockets).toHaveLength(2)
  } finally { store.disconnect() }
})

it('does not retry until the fresh auth check after an immediately refused logout settles', async () => {
  vi.useFakeTimers()
  let resolveFresh!: (valid: boolean) => void
  const checkSession = vi.fn<(signal: AbortSignal) => Promise<boolean>>()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementationOnce(() => new Promise(resolve => { resolveFresh = resolve }))
  const { store, sockets } = connect(checkSession)
  try {
    sockets[0].onerror?.(new Event('error'))
    store.suspendSessionCheck()?.()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(checkSession).toHaveBeenCalledTimes(2)
    expect(sockets).toHaveLength(1)

    resolveFresh(true)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(sockets).toHaveLength(2)
  } finally { store.disconnect() }
})

it('releasing the replaced suspension cannot restart the same generation until its current owner releases', async () => {
  vi.useFakeTimers()
  const checkSession = vi.fn(async () => true)
  const { store, sockets } = connect(checkSession)
  try {
    const releaseStale = store.suspendSessionCheck()
    const releaseCurrent = store.suspendSessionCheck()
    sockets[0].onerror?.(new Event('error'))
    releaseStale?.()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(checkSession).not.toHaveBeenCalled()
    expect(sockets).toHaveLength(1)

    releaseCurrent?.()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(checkSession).toHaveBeenCalledTimes(1)
    expect(sockets).toHaveLength(2)
  } finally { store.disconnect() }
})

it('finishes telemetry for an explicitly cancelled current authorization check', async () => {
  vi.useFakeTimers()
  const finish = vi.spyOn(ActionScope.prototype, 'finish')
  const schedule = vi.fn()
  const recovery = createSessionRecovery(() => new Promise(() => {}), vi.fn(), schedule)
  const check = recovery.check(() => true)

  recovery.cancel()
  await check

  expect(finish.mock.calls.some(([outcome]) => ['cancelled', 'superseded'].includes(outcome))).toBe(true)
  expect(schedule).not.toHaveBeenCalled()
})

it('keeps manual retry from reopening the socket during logout revocation', () => {
  vi.useFakeTimers()
  const { store, sockets } = connect(async () => true)
  try {
    const release = store.suspendSessionCheck()
    store.reconnect()
    expect(sockets).toHaveLength(1)

    release?.()
    store.reconnect()
    expect(sockets).toHaveLength(2)
  } finally { store.disconnect() }
})
