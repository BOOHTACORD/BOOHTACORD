import { afterEach, expect, it, vi } from 'vitest'
import { defaultAdmission } from './defaults'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it.each(['acquire', 'credential', 'release'] as const)('bounds and aborts a stalled %s request', async kind => {
  vi.useFakeTimers()
  let signal: AbortSignal | undefined
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    signal = init?.signal ?? undefined
    return await new Promise<Response>(() => {})
  })
  const result = kind === 'acquire'
    ? defaultAdmission.acquire('channel-1', false)
    : defaultAdmission[kind]('lease-1')
  const failed = expect(result).rejects.toThrow('Превышено время ожидания')
  await vi.advanceTimersByTimeAsync(5000)
  await failed
  expect(signal?.aborted).toBe(true)
})
