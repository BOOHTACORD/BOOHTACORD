import { afterEach, expect, it, vi } from 'vitest'
import { createRecoveryAttempt } from './recovery_attempt'
import type { VoiceRecoveryTarget } from './recovery'

afterEach(() => vi.restoreAllMocks())

it.each([null, 'old'])('reuses the intent after a lost response with terminal lease %s', async terminalLease => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
  const join = vi.fn(async () => {})
  const context = {
    serverDisconnected: () => false, activeChannelId: () => undefined,
    hasActive: () => false, join, restoreDeafen: async () => {},
    rememberLease: () => {}, leaseId: () => terminalLease,
    lastFailure: () => new Error('lost response'), denyAccess: () => {},
  }
  const attempt = createRecoveryAttempt(context)
  const target: VoiceRecoveryTarget = { channelId: 'voice-1', leaseId: 'old', joinMode: 'listener', deafened: false }
  expect(await attempt(target, () => true)).toBe('retry')
  expect(await attempt(target, () => true)).toBe('retry')
  expect(join.mock.calls).toHaveLength(2)
  const first = join.mock.calls[0] as unknown[]
  const second = join.mock.calls[1] as unknown[]
  for (const call of [first, second]) {
    // Recovery must neither request a transfer nor enable an automatic transfer retry.
    expect(call.slice(0, 5)).toEqual(['voice-1', false, 'listener', false, true])
  }
  expect(first[5]).toMatch(/^[0-9a-f-]{36}$/)
  expect(second[5]).toBe(first[5])
})
