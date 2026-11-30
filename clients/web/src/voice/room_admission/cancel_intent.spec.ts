import { afterEach, expect, it, vi } from 'vitest'
import { cancelPendingRecoveryIntent } from './cancel_intent'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('retries a failed exact-intent cancellation and stops after server acknowledgment', async () => {
  vi.useFakeTimers()
  const requests = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('{}', {status:503}))
    .mockResolvedValueOnce(new Response(null, {status:204,headers:{'X-Voice-Recovery-Cancelled':'1'}}))
  cancelPendingRecoveryIntent('intent-1','voice-1')
  await vi.advanceTimersByTimeAsync(1000)
  expect(requests).toHaveBeenCalledTimes(2)
  expect(requests.mock.calls.every(call => call[1]?.method === 'DELETE')).toBe(true)
  await vi.advanceTimersByTimeAsync(60000)
  expect(requests).toHaveBeenCalledTimes(2)
})

it('does not claim cancellation support when an old server omits acknowledgment', async () => {
  vi.useFakeTimers()
  const requests = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, {status:204}))
  cancelPendingRecoveryIntent('intent-1','voice-1')
  await vi.advanceTimersByTimeAsync(60000)
  expect(requests).toHaveBeenCalledOnce()
})
