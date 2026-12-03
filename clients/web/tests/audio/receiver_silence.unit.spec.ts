import { afterEach, expect, it, vi } from 'vitest'
import { awaitReceiverSilence } from './receiver_silence'

const window = (peak = 0, missingSamples = 0) => ({ samples: 4864, peak, nonfinite: 0, missingSamples })
afterEach(() => vi.useRealTimers())

it('retains the decoder tail and requires three consecutive real quiet windows', async () => {
  vi.useFakeTimers()
  const windows = [window(.000122), window(.000031), window(), window()]
  const result = awaitReceiverSilence(() => windows.length ? [windows.shift()!] : [])
  await vi.advanceTimersByTimeAsync(100)
  expect(await result).toEqual({ settling: [window(.000122)], muted: [window(.000031), window(), window()] })
})

it('resets the quiet run when a later decoded window exceeds the unchanged threshold', async () => {
  vi.useFakeTimers()
  const windows = [window(), window(), window(.2), window(), window(), window()]
  const result = awaitReceiverSilence(() => windows.length ? [windows.shift()!] : [])
  await vi.advanceTimersByTimeAsync(150)
  expect((await result).settling).toEqual([window(), window(), window(.2)])
})

it('does not overlook a loud window queued after three quiet windows in the same read', async () => {
  vi.useFakeTimers()
  let first = true
  const result = awaitReceiverSilence(() => {
    if (!first) return []
    first = false
    return [window(), window(), window(), window(.2)]
  }).catch(error => error)
  await vi.advanceTimersByTimeAsync(1000)
  expect(await result).toBeInstanceOf(Error)
})

it.each(['active', 'boundary', 'empty', 'missing', 'nonfinite', 'short'])(
  'fails within one second for %s input instead of accepting an empty or invalid meter', async kind => {
    vi.useFakeTimers()
    const read = () => kind === 'empty' ? [] : [{ ...window(kind === 'active' ? .2 : kind === 'boundary' ? .0001 : 0),
      missingSamples: kind === 'missing' ? 4864 : 0,
      nonfinite: kind === 'nonfinite' ? 1 : 0, samples: kind === 'short' ? 128 : 4864 }]
    const result = awaitReceiverSilence(read).catch(error => error)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await result).toBeInstanceOf(Error)
    expect((await result).message).toContain('Receiver did not reach three real silent windows within 1000ms')
  },
)
