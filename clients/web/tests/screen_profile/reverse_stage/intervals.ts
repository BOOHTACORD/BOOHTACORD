// The reverse fixture publishes one VP8 layer. Keep WebRTC identities in memory.
type Snapshot = {
  identity: string
  timestamp: number
  source?: string
  sourceTime?: number
  captured?: number
  encoded?: number
  sent?: number
}

function elapsed(now?: number, then?: number) {
  if (now == null || then == null || !Number.isFinite(now) || !Number.isFinite(then)) return null
  const ms = now - then
  return ms >= 250 && ms <= 2500 ? ms : null
}

function fps(ms: number | null, now?: number, then?: number) {
  if (ms == null || now == null || then == null || !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(then) || then < 0 || now < then) return null
  return (now - then) * 1000 / ms
}

export function reverseIntervals() {
  let previous: Snapshot | undefined
  return (report: RTCStatsReport) => {
    const before = previous
    previous = undefined
    const tracks: RTCOutboundRtpStreamStats[] = []
    report.forEach(row => {
      if (row.type === 'outbound-rtp' && (row.kind ?? row.mediaType) === 'video' && row.active !== false) {
        tracks.push(row)
      }
    })
    if (tracks.length !== 1) return null
    const row = tracks[0]
    if (!row.id || !Number.isInteger(row.ssrc) || !Number.isFinite(row.timestamp)) return null
    const input = row.mediaSourceId ? report.get(row.mediaSourceId) : null
    const source = input?.type === 'media-source' && input.id === row.mediaSourceId ? input : undefined
    const identity = JSON.stringify([row.id, row.ssrc, row.rid, row.codecId])
    previous = {
      identity, timestamp: row.timestamp, encoded: row.framesEncoded, sent: row.framesSent,
      source: source?.id, sourceTime: source?.timestamp, captured: source?.frames,
    }
    const windowMs = elapsed(row.timestamp, before?.timestamp)
    if (!before || before.identity !== identity || windowMs === null) return null
    const captureWindowMs = source && before.source === source.id &&
      Math.abs(source.timestamp - row.timestamp) <= 250 &&
      Math.abs((before.sourceTime ?? NaN) - before.timestamp) <= 250
      ? elapsed(source.timestamp, before.sourceTime) : null
    const transport = row.transportId && report.get(row.transportId)
    const pair = transport?.type === 'transport' && report.get(transport.selectedCandidatePairId)
    const local = pair?.type === 'candidate-pair' && report.get(pair.localCandidateId)
    const protocol = local?.type === 'local-candidate' ? local.protocol : null
    return {
      windowMs, captureWindowMs,
      captureFps: fps(captureWindowMs, source?.frames, before.captured),
      encodedFps: fps(windowMs, row.framesEncoded, before.encoded),
      sentFps: fps(windowMs, row.framesSent, before.sent),
      protocol: protocol === 'udp' || protocol === 'tcp' ? protocol : null,
    }
  }
}

export async function collectReverseStage(sender: RTCRtpSender, seconds: number) {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 180) throw new Error('Invalid stage duration')
  const next = reverseIntervals()
  const started = performance.now()
  const samples = []
  for (let second = 0; second <= seconds; second++) {
    const wait = started + second * 1000 - performance.now()
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Web sender stats deadline')), 2500)
    })
    const stats = await Promise.race([sender.getStats(), timeout]).finally(() => clearTimeout(timer))
    const measurement = next(stats)
    if (second) samples.push({ elapsedMs: performance.now() - started, measurement })
  }
  return samples
}
