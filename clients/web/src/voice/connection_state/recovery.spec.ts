import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceRecoveryLoop, type VoiceRecoveryTarget } from './recovery'
import { RecoveryTelemetry } from '../recovery_telemetry/state'

const target: VoiceRecoveryTarget = { channelId: 'voice-42', leaseId: 'lease-old', joinMode: 'listener', deafened: true }

afterEach(() => { vi.useRealTimers() })

describe('long-lived voice recovery supervisor', () => {
  it('reports retries and success once with the number of attempts', async () => {
    vi.useFakeTimers()
    const emit = vi.fn()
    const telemetry = new RecoveryTelemetry(emit, () => Date.now())
    const attempt = vi.fn().mockResolvedValueOnce('retry').mockResolvedValueOnce('restored')
    const loop = new VoiceRecoveryLoop(attempt, vi.fn(), () => 0, telemetry)
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1800)
    expect(emit.mock.calls.map(call => call[0].event)).toEqual(['start', 'retry', 'success'])
    expect(emit.mock.calls.at(-1)?.[0]).toMatchObject({ attempt: 2, durationMs: 1800, reason: 'none' })
  })

  it('records explicit cancellation once, never a stale retry', async () => {
    vi.useFakeTimers()
    const emit = vi.fn()
    let settle!: (value: 'retry') => void
    const loop = new VoiceRecoveryLoop(() => new Promise(resolve => { settle = resolve }), vi.fn(), () => 0,
      new RecoveryTelemetry(emit, () => Date.now()))
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1000)
    loop.cancel()
    settle('retry')
    await vi.advanceTimersByTimeAsync(5000)
    expect(emit.mock.calls.map(call => call[0].event)).toEqual(['start', 'cancel'])
  })
  it('records terminal authorization failure without a cancellation event', async () => {
    vi.useFakeTimers()
    const emit = vi.fn()
    const loop = new VoiceRecoveryLoop(async () => 'access', vi.fn(), () => 0,
      new RecoveryTelemetry(emit, () => Date.now()))
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1000)
    expect(emit.mock.calls.map(call => call[0])).toEqual([
      expect.objectContaining({ event: 'start' }),
      expect.objectContaining({ event: 'terminal', reason: 'access', attempt: 1 }),
    ])
  })
  it('keeps retrying beyond SDK attempts in the original channel and mode', async () => {
    vi.useFakeTimers()
    const attempt = vi.fn().mockResolvedValueOnce('retry').mockResolvedValueOnce('retry').mockResolvedValue('restored')
    const loop = new VoiceRecoveryLoop(attempt, vi.fn(), () => 0)
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(800)
    await vi.advanceTimersByTimeAsync(1600)
    expect(attempt).toHaveBeenCalledTimes(3)
    expect(attempt.mock.calls.every(call => call[0] === target)).toBe(true)
    expect(loop.active).toBe(false)
  })

  it('cancels delayed and in-flight callbacks after Leave', async () => {
    vi.useFakeTimers()
    let settle!: (value: 'retry') => void
    const attempt = vi.fn(() => new Promise<'retry'>(resolve => { settle = resolve }))
    const loop = new VoiceRecoveryLoop(attempt, vi.fn())
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1000)
    loop.cancel()
    settle('retry')
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(90000)
    expect(attempt).toHaveBeenCalledOnce()
    expect(loop.active).toBe(false)
  })

  it('stops on a terminal error without another attempt', async () => {
    vi.useFakeTimers()
    const attempt = vi.fn().mockResolvedValue('stop')
    const loop = new VoiceRecoveryLoop(attempt, vi.fn())
    loop.start(target)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(90000)
    expect(attempt).toHaveBeenCalledOnce()
    expect(loop.channelId).toBeNull()
  })
})
