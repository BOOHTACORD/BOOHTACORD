import { afterEach, expect, it, vi } from 'vitest'
import { sessionCookieOperation } from './operation'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('uses one exclusive origin lock with cancellable acquisition in supported browsers', async () => {
  const request = vi.fn(async (_name, _options, operation) => operation())
  vi.stubGlobal('navigator', { locks: { request } })
  await expect(sessionCookieOperation(async () => 'settled')).resolves.toBe('settled')
  expect(request).toHaveBeenCalledWith('boohtacord:session-cookie:v1',
    { mode: 'exclusive', signal: expect.any(AbortSignal) }, expect.any(Function))
})

it('bounds a network blackhole and permits the next operation after abort', async () => {
  vi.useFakeTimers()
  let signal!: AbortSignal
  const pending = sessionCookieOperation(active => {
    signal = active
    return new Promise((_resolve, reject) => active.addEventListener('abort', () => reject(active.reason), { once: true }))
  }).catch(error => error)
  await vi.advanceTimersByTimeAsync(19999)
  expect(signal.aborted).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(await pending).toMatchObject({ name: 'TimeoutError' })
  expect(signal.aborted).toBe(true)
  await expect(sessionCookieOperation(async () => 'next')).resolves.toBe('next')
})

it('does not poison document-local ordering when the preceding operation fails', async () => {
  await expect(sessionCookieOperation(async () => { throw new Error('offline') })).rejects.toThrow('offline')
  await expect(sessionCookieOperation(async () => 'retry')).resolves.toBe('retry')
})
