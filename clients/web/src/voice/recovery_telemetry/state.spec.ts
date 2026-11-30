import { describe, expect, it, vi } from 'vitest'
import { RecoveryTelemetry, type RecoveryRecord } from './state'

describe('voice recovery telemetry', () => {
  it('records bounded lifecycle, attempts and a duration over 15 minutes without identifiers', () => {
    let now = 100
    const emit = vi.fn()
    const telemetry = new RecoveryTelemetry(emit, () => now)
    telemetry.start()
    telemetry.attempt()
    telemetry.retry('network', 800)
    now += 901_000
    telemetry.attempt()
    telemetry.finish('success', 'none')
    telemetry.finish('cancel', 'user')
    expect(emit.mock.calls.map(call => call[0])).toEqual([
      { event: 'start', reason: 'none', attempt: 0, durationMs: 0, delayMs: 0 },
      { event: 'retry', reason: 'network', attempt: 1, durationMs: 0, delayMs: 800 },
      { event: 'success', reason: 'none', attempt: 2, durationMs: 901_000, delayMs: 0 },
    ])
  })

  it('makes cancel and terminal distinct and never lets reporting break recovery', () => {
    const emit = vi.fn((_record: RecoveryRecord) => { throw new Error('telemetry unavailable') })
    const telemetry = new RecoveryTelemetry(emit, () => 0)
    expect(() => { telemetry.start(); telemetry.attempt(); telemetry.finish('cancel', 'user') }).not.toThrow()
    telemetry.start()
    telemetry.finish('terminal', 'access')
    expect(emit.mock.calls.map(call => call[0].event)).toEqual(['start', 'cancel', 'start', 'terminal'])
  })
})
