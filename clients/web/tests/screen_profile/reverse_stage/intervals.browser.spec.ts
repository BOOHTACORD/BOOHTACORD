import { expect, test } from '@playwright/test'
import { reverseIntervals } from './intervals'

function report(ms: number, frames: number | undefined, source = 'private-input', sent = 34) {
  const values = [
    { type: 'media-source', id: source, timestamp: ms, frames, framesPerSecond: 60 },
    { type: 'outbound-rtp', id: 'private-video', kind: 'video', timestamp: ms, ssrc: 44,
      mediaSourceId: source, framesEncoded: Math.floor(ms * 0.037), framesSent: sent,
      transportId: 'private-transport', qualityLimitationReason: 'none' },
    { type: 'transport', id: 'private-transport', selectedCandidatePairId: 'private-pair' },
    { type: 'candidate-pair', id: 'private-pair', localCandidateId: 'private-local' },
    { type: 'local-candidate', id: 'private-local', protocol: 'udp' },
  ]
  return new Map(values.map(value => [value.id, value])) as unknown as RTCStatsReport
}

test('reverse publisher separates source, encoder and packetizer counters without leaking IDs', () => {
  const next = reverseIntervals()
  expect(next(report(0, 0, undefined, 0))).toBeNull()
  const interval = next(report(1000, 55))
  expect(interval).toMatchObject({ captureFps: 55, encodedFps: 37, sentFps: 34, protocol: 'udp' })
  expect(JSON.stringify(interval)).not.toMatch(/private|ssrc|mediaSourceId/)
  expect(next(report(2000, undefined))).toMatchObject({ captureFps: null, encodedFps: 37, sentFps: 0 })
  expect(next(report(3000, 300, 'replacement'))?.captureFps).toBeNull()
  expect(next(report(4000, 310, 'replacement', 2))?.sentFps).toBeNull()
  expect(next(report(8000, 500, 'replacement', 6))).toBeNull()
  expect(next(new Map() as unknown as RTCStatsReport)).toBeNull()
  expect(next(report(9000, 550))).toBeNull()
})

test('Chromium measures real synthetic video without microphone, screen picker or external peer', async ({page}) => {
  await page.goto('/tests/screen_profile/descriptor_sender.html')
  const result = await page.evaluate(async () => {
    const {collectReverseStage} = await import('/tests/screen_profile/reverse_stage/intervals.ts' as string)
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    const paint = setInterval(() => {
      ctx.fillStyle = 'hsl(' + Math.floor(performance.now()) % 360 + ',80%,40%)'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }, 33)
    const a = new RTCPeerConnection({iceServers: []}), b = new RTCPeerConnection({iceServers: []})
    try {
      const sender = a.addTrack(stream.getVideoTracks()[0], stream)
      const offer = await a.createOffer()
      await a.setLocalDescription(offer)
      await b.setRemoteDescription(offer)
      const answer = await b.createAnswer()
      await b.setLocalDescription(answer)
      await a.setRemoteDescription(answer)
      for (const [source, target] of [[a, b], [b, a]]) {
        if (source.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
          source.onicegatheringstatechange = () => { if (source.iceGatheringState === 'complete') resolve() }
        })
        for (const line of source.localDescription!.sdp.split('\r\n')) {
          if (line.startsWith('a=candidate:')) await target.addIceCandidate({candidate: line.slice(2), sdpMLineIndex: 0})
        }
      }
      const samples = await collectReverseStage(sender, 3)
      return samples.map((snapshot: {measurement: unknown}) => snapshot.measurement)
    } finally {
      clearInterval(paint)
      stream.getTracks().forEach(track => track.stop())
      a.close()
      b.close()
    }
  })
  expect(result).toHaveLength(3)
  const interval = result.find((row: any) => row?.sentFps > 0 && row.encodedFps > 0 && row.captureFps > 0)
  expect(interval).toBeDefined()
  console.log('Synthetic publisher', interval)
})
