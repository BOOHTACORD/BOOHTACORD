import { expect, test } from '@playwright/test'
import { decodedP05Fps, encodedP05Fps } from './metrics'
import { continuityForTrack, createRtpContinuity } from './stats_continuity'
import { sanitizeTrackStats } from './stats'

test('FPS is measured only across the same known RTP stream', () => {
  const sample = (ms: number, frames: number, revision: number | null) => ({
    monotonicMs: ms,
    visibilityState: 'visible',
    outbound: { layers: [{ rid: 'single', framesEncoded: frames, streamRevision: revision }] },
    inbound: { layers: [{ rid: 'single', framesDecoded: frames, streamRevision: revision }] },
  })

  const stable30 = [sample(0, 100, 1), sample(1000, 130, 1)]
  expect(encodedP05Fps(stable30)).toBe(30)
  expect(decodedP05Fps(stable30)).toBe(30)

  // The replacement starts with a larger counter but represents another SSRC.
  const replacement = [sample(0, 100, 1), sample(1000, 10000, 2)]
  expect(encodedP05Fps(replacement)).toBeNull()
  expect(decodedP05Fps(replacement)).toBeNull()
  expect(encodedP05Fps([sample(0, 100, null), sample(1000, 130, null)])).toBeNull()
})

test('layers sharing a RID are never compared across streams', () => {
  const samples = [
    { monotonicMs: 0, visibilityState: 'visible', outbound: { layers: [
      { rid: 'single', streamRevision: 2, framesEncoded: 1000 },
      { rid: 'single', streamRevision: 1, framesEncoded: 100 },
    ] } },
    { monotonicMs: 1000, visibilityState: 'visible', outbound: { layers: [
      { rid: 'single', streamRevision: 1, framesEncoded: 130 },
      { rid: 'single', streamRevision: 2, framesEncoded: 1010 },
    ] } },
  ]
  expect(encodedP05Fps(samples)).toBe(10)
})

test('sanitized stream revisions follow id and SSRC without exporting them', () => {
  const tracker = createRtpContinuity()
  const report = (id: string, ssrc: number | undefined, frames: number) => new Map([
    ['entry', { type: 'inbound-rtp', kind: 'video', id, ssrc, framesDecoded: frames }],
  ]) as unknown as RTCStatsReport
  const read = (id: string, ssrc: number | undefined, frames: number) =>
    sanitizeTrackStats(report(id, ssrc, frames), 'inbound', tracker).layers[0]
  const first = read('private-rtp-id', 123456789, 30)
  const second = read('private-rtp-id', 123456789, 60)
  const replacedSsrc = read('private-rtp-id', 987654321, 1000)
  const unknown = read('private-rtp-id', undefined, 1020)
  const afterGap = read('private-rtp-id', 987654321, 1050)
  expect(first.streamRevision).toEqual(expect.any(Number))
  expect(second.streamRevision).toBe(first.streamRevision)
  expect(replacedSsrc.streamRevision).not.toBe(second.streamRevision)
  expect(unknown.streamRevision).toBeNull()
  expect(afterGap.streamRevision).not.toBe(replacedSsrc.streamRevision)
  expect(JSON.stringify([first, second, replacedSsrc, unknown, afterGap]))
    .not.toMatch(/private-rtp-id|123456789|987654321/)
})

test('duplicate identities and replacement track objects do not share revisions', () => {
  const identity = { id: 'private-id', ssrc: 42 }
  const first = continuityForTrack({})
  const second = continuityForTrack({})
  const initial = first.revisions([identity])[0]
  expect(second.revisions([identity])[0]).not.toBe(initial)
  expect(first.revisions([identity, identity])).toEqual([null, null])
  expect(first.revisions([identity])[0]).not.toBe(initial)
  first.revisions([])
  expect(first.revisions([identity])[0]).not.toBe(initial)
})
