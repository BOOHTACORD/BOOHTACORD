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

it('samples measured source pixels and sent frames separately and resets all rates on source replacement', () => {
  const sampler = new ScreenSenderLayerSampler()
  sampler.sample([{ ...row(1000, 100, 80), framesSent: 60 }], 1000)
  const next = { ...row(3000, 185, 154), captureWidth: 1600, captureHeight: 900, framesSent: 130 }
  expect(sampler.sample([next], 3000).selected).toMatchObject({
    captureWidth: 1600, captureHeight: 900, capturedFramesPerSecond: 42.5, framesPerSecond: 37, sentFramesPerSecond: 35,
  })
  expect(sampler.sample([{ ...row(4000, 220, 180, 'new'), framesSent: 155 }], 4000).selected).toBeNull()
})

it('preserves actual zeros only when the two fresh samples are comparable', () => {
  const sampler = new ScreenSenderLayerSampler()
  const frozen = (time: number) => ({ ...row(time, 90, 85), framesSent: 80 })
  expect(sampler.sample([frozen(1000)], 1000).selected).toBeNull()
  expect(sampler.sample([frozen(2000)], 2000).selected).toMatchObject({
    capturedFramesPerSecond: 0, framesPerSecond: 0, sentFramesPerSecond: 0,
  })
  expect(sampler.sample([frozen(13000)], 13000).selected).toBeNull()
})

it('compares Chrome fractional stats with the millisecond wall clock without rounding the interval', () => {
  const sampler = new ScreenSenderLayerSampler()
  sampler.sample([row(1000.20, 50, 40)], 1000)
  const current = sampler.sample([row(2000.80, 110, 75)], 2000)
  expect(current.selected?.framesPerSecond).toBeCloseTo(35000 / 1000.60, 6)
  expect(current.selected?.capturedFramesPerSecond).toBeCloseTo(60000 / 1000.60, 6)
  expect(sampler.sample([row(3001, 150, 110)], 3000).selected).toBeNull()
})
