import { expect, it } from 'vitest'
import { buildSenderScreenReport } from '../screen_client_reporter'
import { ScreenSenderLayerSampler, type RawScreenLayerStats } from '../screen_sender_layers'

it('reports actual capture FPS separately from configured capture and encode FPS', () => {
  const sampler = new ScreenSenderLayerSampler()
  const row: RawScreenLayerStats = { id: 'out', timestamp: 1000, active: true, frameWidth: 1920, frameHeight: 1080,
    captureSourceId: 'source', captureTimestamp: 1000, capturedFrames: 100, framesEncoded: 80, framesSent: 76, bytesSent: 50000 }
  sampler.sample([row], 1000)
  const { selected } = sampler.sample([{ ...row, timestamp: 2000, captureTimestamp: 2000, capturedFrames: 145,
    framesEncoded: 122, framesSent: 117, bytesSent: 80000 }], 2000)
  const report = buildSenderScreenReport('desktop_web', {
    source: 'ACTIVE', collectionState: 'active', audioTrack: 'ABSENT', connectionQuality: 'GOOD',
    measured: { width: 1920, height: 1080, framesPerSecond: 42 }, selectedLayer: selected,
    profileCheck: { status: 'adapted', reason: 'none', attempts: 0, captureFps: 60 },
  }, 'P1080_60')
  expect(report).toMatchObject({ capture_fps: 60, captured_fps: 45, encoded_fps: 42, sent_fps: 41, target_fps: 60 })
})
