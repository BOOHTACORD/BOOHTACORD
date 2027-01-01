import { scaledOutput } from './screen_profile/monitor_scaling/session'
import type { ScreenSenderStats } from './screen_diagnostics'
import type { RawScreenLayerStats } from './screen_sender_layers'
import { screenSenderStatsSampler } from './screen_stats_sampler'
import { sourceCountersFromReport } from './viewer_diagnosis/capture'

export interface LiveKitScreenVideoTrack {
  sender?: Pick<RTCRtpSender, 'getStats'>
  isMuted?: boolean
  currentBitrate?: number
  getSenderStats(): Promise<ScreenSenderStats[]>
  getSourceTrackSettings(): MediaTrackSettings
  mediaStreamTrack: { readyState: string; id?: string }
}

// Chrome may count only frames admitted by the sender in media-source.frames.
// Read the bound track counter without creating another media consumer.
function deliveredFrames(track: LiveKitScreenVideoTrack['mediaStreamTrack']): number | undefined {
  try {
    const value = (track as { stats?: { deliveredFrames?: number } }).stats?.deliveredFrames
    return value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : undefined
  } catch {
    return undefined
  }
}

function relatedRemoteInbound(report: RTCStatsReport): Map<string, Record<string, unknown>> {
  const related = new Map<string, Record<string, unknown>>()
  report.forEach(stat => {
    const row = stat as unknown as Record<string, unknown>
    if (row.type === 'remote-inbound-rtp' && typeof row.localId === 'string') related.set(row.localId, row)
  })
  return related
}

function number(row: Record<string, unknown>, key: string): number | undefined {
  const field = row[key]
  return typeof field === 'number' && Number.isFinite(field) ? field : undefined
}

function text(row: Record<string, unknown>, key: string): string | undefined {
  const field = row[key]
  return typeof field === 'string' && field.length > 0 ? field : undefined
}

export async function readLiveKitScreenSenderStats(video: LiveKitScreenVideoTrack): Promise<{
  rows: RawScreenLayerStats[]
  counters: { capturedFrames: number | null; encodedFrames: number | null }
}> {
  if (!video.sender) return { rows: [], counters: { capturedFrames: null, encodedFrames: null } }
  const report = await screenSenderStatsSampler.read(video.sender)
  const remoteInbound = relatedRemoteInbound(report)
  const track = video.mediaStreamTrack
  const delivered = deliveredFrames(track)
  const published = scaledOutput(track) ?? track
  const codecs = new Map<string, string>()
  report.forEach(stat => {
    const row = stat as unknown as Record<string, unknown>
    if (row.type === 'codec' && typeof row.id === 'string' && typeof row.mimeType === 'string') codecs.set(row.id, row.mimeType)
  })
  const rows: RawScreenLayerStats[] = []
  report.forEach(stat => {
    const row = stat as unknown as Record<string, unknown>
    if (row.type !== 'outbound-rtp' || (row.kind ?? row.mediaType) !== 'video') return
    const codecId = text(row, 'codecId')
    const sourceId = text(row, 'mediaSourceId')
    const source = sourceId ? report.get(sourceId) as unknown as Record<string, unknown> | undefined : undefined
    const mediaSource = source?.type === 'media-source' && (source.kind ?? source.mediaType ?? 'video') === 'video' ? source : undefined
    // A cached outbound report can still refer to the replaced capture.
    if (published.id && mediaSource?.trackIdentifier && mediaSource.trackIdentifier !== published.id) return
    const bound = Boolean(published.id && mediaSource?.trackIdentifier === published.id)
    const sourceTime = mediaSource && number(mediaSource, 'timestamp')
    const useTrack = bound && delivered !== undefined && sourceTime !== undefined
    const mediaFrames = mediaSource && number(mediaSource, 'frames')
    const candidate = typeof row.id === 'string' ? remoteInbound.get(row.id) : undefined
    const remote = candidate && (candidate.ssrc === undefined || row.ssrc === candidate.ssrc) ? candidate : undefined
    rows.push({
      id: text(row, 'id'), timestamp: number(row, 'timestamp') ?? NaN,
      ssrc: number(row, 'ssrc'), rid: text(row, 'rid'), codec: codecId ? codecs.get(codecId) : undefined,
      active: typeof row.active === 'boolean' ? row.active : undefined,
      frameWidth: number(row, 'frameWidth'), frameHeight: number(row, 'frameHeight'),
      mediaSourceFrames: mediaFrames, mediaSourceTimestamp: sourceTime,
      capturedFrames: useTrack ? delivered : mediaFrames,
      captureCounter: useTrack ? 'track' : 'media-source',
      captureSourceId: mediaSource && sourceId,
      captureTimestamp: useTrack ? Date.now() : sourceTime,
      captureWidth: mediaSource && number(mediaSource, 'width'),
      captureHeight: mediaSource && number(mediaSource, 'height'),
      framesSent: number(row, 'framesSent'),
      framesEncoded: number(row, 'framesEncoded'), bytesSent: number(row, 'bytesSent'),
      retransmittedBytesSent: number(row, 'retransmittedBytesSent'), packetsSent: number(row, 'packetsSent'),
      packetsLost: number(remote ?? {}, 'packetsLost'), roundTripTime: number(remote ?? {}, 'roundTripTime'),
      qualityLimitationReason: text(row, 'qualityLimitationReason'),
      qualityLimitationDurations: row.qualityLimitationDurations && typeof row.qualityLimitationDurations === 'object' ? Object.fromEntries(['none', 'cpu', 'bandwidth', 'other'].flatMap(key => {
        const value = number(row.qualityLimitationDurations as Record<string, unknown>, key); return value !== undefined && value >= 0 ? [[key, value]] : []
      })) : undefined,
      nackCount: number(row, 'nackCount'), pliCount: number(row, 'pliCount'), firCount: number(row, 'firCount'),
      totalEncodeTime: number(row, 'totalEncodeTime'),
    })
  })
  return { rows, counters: sourceCountersFromReport(report) }
}
