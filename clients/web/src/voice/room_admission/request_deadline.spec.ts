import { afterEach, expect, it, vi } from 'vitest'
import { withRequestDeadline } from './request_deadline'

afterEach(() => vi.useRealTimers())

it('aborts a stalled operation and rejects within the deadline', async () => {
  vi.useFakeTimers()
  let signal: AbortSignal | undefined
  const operation = withRequestDeadline(async current => {
    signal = current
    return await new Promise<string>(() => {})
  }, 5000)
  const failure = expect(operation).rejects.toThrow('Превышено время ожидания')
  await vi.advanceTimersByTimeAsync(5000)
  await failure
  expect(signal?.aborted).toBe(true)
})

it('returns a timely result and clears the deadline', async () => {
  vi.useFakeTimers()
  let signal: AbortSignal | undefined
  const result = await withRequestDeadline(async current => { signal = current; return 42 }, 5000)
  await vi.advanceTimersByTimeAsync(5000)
  expect(result).toBe(42)
  expect(signal?.aborted).toBe(false)
})
