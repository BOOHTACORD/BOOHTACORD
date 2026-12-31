import type { RawScreenLayerStats, ScreenLayerDiagnostics } from './screen_sender_layer_types'
export type { RawScreenLayerStats, ScreenLayerDiagnostics } from './screen_sender_layer_types'

interface PreviousLayer extends RawScreenLayerStats { key: string }
const maximumLayers = 8
const maximumAgeMs = 10_000
const counter = (value: number | undefined): boolean => value !== undefined && Number.isFinite(value) && value >= 0

export function screenSenderLayerId(row: RawScreenLayerStats, index: number): string {
  return row.id ? `${row.id}:${row.ssrc ?? ''}:${row.rid ?? ''}` : `${row.ssrc ?? ''}:${row.rid ?? ''}:${index}`
}

export class ScreenSenderLayerSampler {
  private previous = new Map<string, PreviousLayer>()

  clear(): void { this.previous.clear() }

  sample(rows: RawScreenLayerStats[], now: number): { layers: ScreenLayerDiagnostics[]; selected: ScreenLayerDiagnostics | null } {
    const next = new Map<string, PreviousLayer>()
    const layers = rows.slice(0, maximumLayers).map((row, index) => {
      const key = screenSenderLayerId(row, index)
      const last = this.previous.get(key)
      const previous = last?.captureSourceId === row.captureSourceId ? last : undefined
      // Date.now() truncates milliseconds. Preserve WebRTC fractions for deltas only.
      const age = now - Math.floor(row.timestamp)
      const elapsed = previous ? row.timestamp - previous.timestamp : 0
      const validWindow = Boolean(previous && elapsed > 0 && elapsed <= maximumAgeMs && age >= 0 && age <= maximumAgeMs)
      const reset = validWindow && [
        [row.framesEncoded, previous?.framesEncoded], [row.bytesSent, previous?.bytesSent],
        [row.packetsSent, previous?.packetsSent],
        [row.retransmittedBytesSent, previous?.retransmittedBytesSent], [row.nackCount, previous?.nackCount],
        [row.pliCount, previous?.pliCount], [row.firCount, previous?.firCount], [row.totalEncodeTime, previous?.totalEncodeTime],
      ].some(([current, before]) => counter(current) && counter(before) && current! < before!)
      const validInterval = validWindow && !reset && previous?.active !== false && row.active !== false
      const delta = (current: number | undefined, before: number | undefined): number | null =>
        validInterval && counter(current) && counter(before) && current! >= before! ? current! - before! : null
      const frames = delta(row.framesEncoded, previous?.framesEncoded)
      const transmitted = delta(row.framesSent, previous?.framesSent)
      const mediaFrames = delta(row.mediaSourceFrames, previous?.mediaSourceFrames)
      const mediaWindow = (row.mediaSourceTimestamp ?? NaN) - (previous?.mediaSourceTimestamp ?? NaN)
      const mediaAge = now - Math.floor(row.mediaSourceTimestamp ?? NaN)
      const freshMedia = mediaAge >= 0 && mediaAge <= maximumAgeMs
      const mediaRate = mediaFrames !== null && freshMedia && mediaWindow > 0 && mediaWindow <= maximumAgeMs
        ? mediaFrames * 1000 / mediaWindow : null
      const captured = row.captureSourceId && previous && row.captureCounter === previous.captureCounter
        ? delta(row.capturedFrames, previous.capturedFrames) : null
      const captureWindow = (row.captureTimestamp ?? NaN) - (previous?.captureTimestamp ?? NaN)
      const captureAge = now - Math.floor(row.captureTimestamp ?? NaN)
      const sourceFresh = captureAge >= 0 && captureAge <= maximumAgeMs && (row.captureCounter !== 'track' || freshMedia)
      const captureFps = captured !== null && sourceFresh && captureWindow > 0 && captureWindow <= maximumAgeMs
        ? captured * 1000 / captureWindow : null
      const bytes = delta(row.bytesSent, previous?.bytesSent)
      const retransmitted = delta(row.retransmittedBytesSent, previous?.retransmittedBytesSent)
      const sent = delta(row.packetsSent, previous?.packetsSent)
      const lost = delta(row.packetsLost, previous?.packetsLost)
      const nacks = delta(row.nackCount, previous?.nackCount)
      const plis = delta(row.pliCount, previous?.pliCount)
      const firs = delta(row.firCount, previous?.firCount)
      const encodeTime = delta(row.totalEncodeTime, previous?.totalEncodeTime)
      const stale = !Number.isFinite(row.timestamp) || age < 0 || age > maximumAgeMs
      const progressed = [frames, bytes, sent].some(value => value !== null && value > 0)
      const state = stale ? 'STALE' : row.active === false ? 'INACTIVE' : reset ? 'UNKNOWN'
        : frames !== null ? progressed && frames > 0 ? 'ACTIVE' : 'INACTIVE' : 'UNKNOWN'
      const validFrames = validInterval && (state === 'ACTIVE' || row.active === true)
      const rate = (value: number | null, multiplier: number): number | null => state === 'ACTIVE' && validInterval && value !== null ? value * multiplier / elapsed : null
      const packetLossPercent = state === 'ACTIVE' && sent !== null && lost !== null && sent > 0 && lost <= sent
        ? lost * 100 / sent : null
      if (!stale) next.set(key, previous && row.timestamp === previous.timestamp ? previous : {
        ...row, key, captureTimestamp: sourceFresh ? row.captureTimestamp : undefined,
        mediaSourceTimestamp: freshMedia ? row.mediaSourceTimestamp : undefined,
      })
      return {
        qualityLimitationDurations: row.qualityLimitationDurations,
        id: key, ...(row.rid ? { rid: row.rid } : {}), ...(row.codec ? { codec: row.codec } : {}), state,
        ...(counter(row.frameWidth) && row.frameWidth! > 0 ? { frameWidth: row.frameWidth } : {}),
        ...(counter(row.frameHeight) && row.frameHeight! > 0 ? { frameHeight: row.frameHeight } : {}),
        windowMs: validInterval ? elapsed : null, framesPerSecond: validFrames && frames !== null ? frames * 1000 / elapsed : null, bitrateBps: validInterval && bytes !== null ? bytes * 8000 / elapsed : null, retransmittedBps: rate(retransmitted, 8000), packetLossPercent,
        ...(validFrames && transmitted !== null && transmitted * 1000 / elapsed <= 240
          ? { sentFramesPerSecond: transmitted * 1000 / elapsed } : {}),
        ...(validFrames && captureFps !== null && captureFps <= 240 ? {
          captureCounter: row.captureCounter,
          capturedFramesPerSecond: captureFps, captureWindowMs: captureWindow, captureTimestamp: Math.floor(row.captureTimestamp!),
          captureWidth: row.captureWidth, captureHeight: row.captureHeight,
        } : {}),
        ...(validFrames && mediaRate !== null && mediaRate <= 240 ? { mediaSourceFps: mediaRate } : {}),
        nackPerSecond: rate(nacks, 1000), pliPerSecond: rate(plis, 1000), firPerSecond: rate(firs, 1000),
        encodeMsPerFrame: frames !== null && frames > 0 && encodeTime !== null ? encodeTime * 1000 / frames : null,
        roundTripTimeMs: counter(row.roundTripTime) && row.roundTripTime! <= 60 ? row.roundTripTime! * 1000 : null,
        ...(row.qualityLimitationReason ? { qualityLimitationReason: row.qualityLimitationReason } : {}),
      } satisfies ScreenLayerDiagnostics
    })
    this.previous = next
    const selected = layers.filter(layer => layer.state === 'ACTIVE').sort((a, b) =>
      (b.frameWidth ?? 0) * (b.frameHeight ?? 0) - (a.frameWidth ?? 0) * (a.frameHeight ?? 0))[0] ?? null
    // No advancement is still a measurement for a single explicitly enabled encoding.
    // Never prefer such a layer over a progressing one, or guess between simulcast layers.
    const enabled = layers.filter((layer, index) => rows[index]?.active === true && layer.windowMs !== null)
    return { layers, selected: selected ?? (enabled.length === 1 ? enabled[0]! : null) }
  }
}
