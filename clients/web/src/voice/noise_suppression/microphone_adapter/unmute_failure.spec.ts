import { afterEach, expect, it, vi } from 'vitest'
import type { AudioProcessingOptions } from '../types'
import { fixture } from './auto_fixture'

const options: AudioProcessingOptions = {
  autoGainControl: false, echoCancellation: true, noiseSuppressionMode: 'rnnoise',
}

afterEach(() => { vi.unstubAllEnvs() })

it('keeps fallback muted after a failed unmute until the user explicitly retries', async () => {
  vi.stubEnv('VITE_RNNOISE_ENABLED', 'true')
  const f = fixture()
  await f.adapter.setEnabled(true, options)
  await f.adapter.setEnabled(false, options)
  const callbacks = f.dependencies.createProcessor.mock.calls[0][0] as { onFailure(reason: 'overload'): void }
  const failure = new Error('processor failed')
  f.processor.unmute.mockImplementationOnce(async () => {
    callbacks.onFailure('overload')
    throw failure
  })
  await expect(f.adapter.setEnabled(true, options)).rejects.toBe(failure)
  await vi.waitFor(() => expect(f.adapter.runtimeState.status).toBe('fallback'))
  expect(f.adapter.runtimeState).toMatchObject({
    requestedMode: 'rnnoise', effectiveMode: 'browser', fallbackReason: 'overload',
  })
  expect(f.source.enabled).toBe(false)
  expect(f.output.enabled).toBe(false)
  await f.adapter.setEnabled(true, options)
  expect(f.source.enabled).toBe(true)
  expect(f.dependencies.createProcessor).toHaveBeenCalledOnce()
  await f.adapter.dispose()
})

it('silences capture on a reset timeout even without an engine failure callback', async () => {
  vi.stubEnv('VITE_RNNOISE_ENABLED', 'true')
  const f = fixture()
  f.processor.unmute.mockRejectedValueOnce(new Error('RNNoise reset timeout'))
  await expect(f.adapter.setEnabled(true, options)).rejects.toThrow('RNNoise reset timeout')
  expect(f.source.enabled).toBe(false)
  expect(f.output.enabled).toBe(false)
  expect(f.adapter.runtimeState).toMatchObject({ status: 'error', effectiveMode: 'unknown' })
  await f.adapter.dispose()
})

it('does not revoke a newer enable after an interrupted unmute', async () => {
  vi.stubEnv('VITE_RNNOISE_ENABLED', 'true')
  const f = fixture()
  let reject!: (error: Error) => void
  f.processor.unmute.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail }))
  const first = f.adapter.setEnabled(true, options)
  await vi.waitFor(() => expect(reject).toBeTypeOf('function'))
  const mute = f.adapter.setEnabled(false, options)
  const retry = f.adapter.setEnabled(true, options)
  reject(new Error('interrupted'))
  await expect(first).rejects.toThrow('interrupted')
  await Promise.all([mute, retry])
  expect(f.output.enabled).toBe(true)
  expect(f.adapter.runtimeState.status).toBe('active')
  expect(f.dependencies.createProcessor).toHaveBeenCalledOnce()
  await f.adapter.dispose()
})
