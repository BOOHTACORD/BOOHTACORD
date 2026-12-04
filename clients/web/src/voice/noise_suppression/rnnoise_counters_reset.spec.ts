import { afterEach, expect, it, vi } from 'vitest'
import { RnnoiseTrackProcessor } from './rnnoise_track_processor'

afterEach(() => vi.unstubAllGlobals())

it('does not report counters from an earlier processor generation', async () => {
  vi.stubGlobal('window', { isSecureContext: false })
  const processor = new RnnoiseTrackProcessor()
  processor.runtimeState = { requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active',
    processedFrames: 100, fifoUnderruns: 2, fifoOverruns: 1, processorErrors: 1 }
  await expect(processor.init({ kind: 'audio', track: {}, audioContext: { sampleRate: 48000 } } as never)).rejects.toThrow()
  expect(processor.runtimeState.processedFrames).toBeUndefined()
  expect(processor.runtimeState.fifoUnderruns).toBeUndefined()
  expect(processor.runtimeState.fifoOverruns).toBeUndefined()
  expect(processor.runtimeState.processorErrors).toBeUndefined()
})
