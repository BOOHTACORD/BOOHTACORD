import { afterEach, expect, it, vi } from 'vitest'
import { observeSessionCookieChanges, sessionCookieChanged } from './sync'

afterEach(() => vi.unstubAllGlobals())

it('shares one finite channel, ignores payloads and closes after the last observer', () => {
  let receive!: (event: { data: unknown }) => void
  const current = { postMessage: vi.fn(), addEventListener: vi.fn((_name, callback) => { receive = callback }), removeEventListener: vi.fn(), close: vi.fn() }
  const factory = vi.fn(function () { return current })
  vi.stubGlobal('window', { BroadcastChannel: factory })
  const first = vi.fn(), second = vi.fn()
  const stopFirst = observeSessionCookieChanges(first), stopSecond = observeSessionCookieChanges(second)
  sessionCookieChanged()
  expect(factory).toHaveBeenCalledExactlyOnceWith('boohtacord:session-cookie:v1')
  expect(current.postMessage).toHaveBeenCalledExactlyOnceWith('changed')
  receive({ data: { account: 'unexpected' } })
  expect(second).not.toHaveBeenCalled()
  receive({ data: 'changed' })
  expect(second).toHaveBeenCalledOnce()
  stopFirst(); stopFirst()
  expect(current.close).not.toHaveBeenCalled()
  stopSecond()
  expect(current.close).toHaveBeenCalledOnce()
  expect(current.removeEventListener).toHaveBeenCalledTimes(2)
})

it('keeps authentication usable when browser policy denies BroadcastChannel', () => {
  vi.stubGlobal('window', { BroadcastChannel: function () { throw new DOMException('denied', 'SecurityError') } })
  expect(() => { const stop = observeSessionCookieChanges(vi.fn()); sessionCookieChanged(); stop() }).not.toThrow()
})
