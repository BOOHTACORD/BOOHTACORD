import { describe, expect, it, vi } from 'vitest'
import { createRnnoiseTelemetry } from './telemetry'

describe('RNNoise telemetry', () => {
  it('limits health samples, reports errors and confirmed fallback separately, and excludes private state', () => {
    let time = 0
    const records: Record<string, unknown>[] = []
    const tracer = { startSpan: vi.fn(() => ({ setAttributes: (value: Record<string, unknown>) => records.push(value), end: vi.fn() })) }
    const reporter = createRnnoiseTelemetry(tracer as never, () => time)
    const active = { requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active', processedFrames: 100,
      fifoUnderruns: 0, fifoOverruns: 1, processorErrors: 0, modelId: 'private-model' } as const
    reporter(active); reporter(active)
    time = 9999; reporter(active)
    time = 10000; reporter(active)
    reporter({ ...active, status: 'error', effectiveMode: 'unknown', fallbackReason: 'overload' })
    reporter({ ...active, status: 'fallback', effectiveMode: 'browser', fallbackReason: 'overload' })
    reporter({ ...active, status: 'error', effectiveMode: 'unknown', fallbackReason: 'overload' }, 'fallback_failed')
    expect(records).toHaveLength(5)
    expect(records[0]).toEqual({ 'noise.engine': 'rnnoise', 'noise.status': 'active', 'noise.processed': 'yes',
      'noise.underrun': 'no', 'noise.overrun': 'yes', 'noise.processor_error': 'no' })
    expect(records[2]).toMatchObject({ 'noise.status': 'error', 'noise.reason': 'overload' })
    expect(records[3]).toMatchObject({ 'noise.status': 'fallback', 'noise.reason': 'overload' })
    expect(records[4]).toMatchObject({ 'noise.status': 'fallback_failed', 'noise.reason': 'overload' })
    expect(JSON.stringify(records)).not.toContain('private-model')
  })

  it('does not interfere with microphone processing when tracing throws', () => {
    const tracer = { startSpan: () => { throw new Error('unavailable') } }
    const reporter = createRnnoiseTelemetry(tracer as never, () => 0)
    expect(() => reporter({ requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active' })).not.toThrow()
  })
})
