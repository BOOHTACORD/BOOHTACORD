import { expect, it } from 'vitest'
import { ScreenSenderLayerSampler, type RawScreenLayerStats } from './screen_sender_layers'

const row = (timestamp: number, captured: number, encoded: number, sourceId = 'source-a'): RawScreenLayerStats => ({
  id: 'outbound', active: true, frameWidth: 1920, frameHeight: 1080,
  timestamp, captureTimestamp: timestamp, captureSourceId: sourceId,
  capturedFrames: captured, framesEncoded: encoded, bytesSent: timestamp * 100,
})

it('measures source frames separately from encoded frames for the same interval', () => {
  const sampler = new ScreenSenderLayerSampler()
  sampler.sample([row(1000, 100, 80)], 1000)
  expect(sampler.sample([row(2000, 160, 122)], 2000).selected).toMatchObject({
    capturedFramesPerSecond: 60, framesPerSecond: 42,
  })
  expect(sampler.sample([row(3000, 205, 164)], 3000).selected).toMatchObject({
    capturedFramesPerSecond: 45, framesPerSecond: 42,
  })
})

it('does not bridge a changed or reset source counter, or invent missing capture samples', () => {
  const sampler = new ScreenSenderLayerSampler()
  sampler.sample([row(1000, 100, 100)], 1000)
  expect(sampler.sample([row(2000, 200, 145, 'source-b')], 2000).selected?.capturedFramesPerSecond).toBeUndefined()
  expect(sampler.sample([row(3000, 3, 190, 'source-b')], 3000).selected?.capturedFramesPerSecond).toBeUndefined()
  expect(sampler.sample([row(4000, 48, 235, 'source-b')], 4000).selected?.capturedFramesPerSecond).toBe(45)
  expect(sampler.sample([{ ...row(5000, 90, 280, 'source-b'), capturedFrames: undefined }], 5000).selected?.capturedFramesPerSecond).toBeUndefined()
})


it('rejects a future media-source timestamp', () => {
  const sampler = new ScreenSenderLayerSampler()
  sampler.sample([row(1000, 100, 100)], 1000)
  expect(sampler.sample([{ ...row(2000, 160, 145), captureTimestamp: 2100 }], 2000).selected?.capturedFramesPerSecond).toBeUndefined()
})
