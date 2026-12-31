export interface RawScreenLayerStats {
  id?: string
  timestamp: number
  ssrc?: number
  rid?: string
  codec?: string
  active?: boolean
  frameWidth?: number
  frameHeight?: number
  captureWidth?: number
  captureHeight?: number
  framesSent?: number
  capturedFrames?: number
  mediaSourceFrames?: number
  mediaSourceTimestamp?: number
  captureCounter?: 'track' | 'media-source'
  captureSourceId?: string
  captureTimestamp?: number
  framesEncoded?: number
  bytesSent?: number
  retransmittedBytesSent?: number
  packetsSent?: number
  packetsLost?: number
  roundTripTime?: number
  nackCount?: number
  pliCount?: number
  firCount?: number
  totalEncodeTime?: number
  qualityLimitationDurations?: Partial<Record<'none' | 'cpu' | 'bandwidth' | 'other', number>>
  qualityLimitationReason?: string
}

export interface ScreenLayerDiagnostics {
  id: string
  rid?: string
  codec?: string
  state: 'ACTIVE' | 'INACTIVE' | 'UNKNOWN' | 'STALE'
  frameWidth?: number
  frameHeight?: number
  windowMs: number | null
  framesPerSecond: number | null
  captureWidth?: number
  captureHeight?: number
  captureWindowMs?: number
  captureTimestamp?: number
  sentFramesPerSecond?: number
  capturedFramesPerSecond?: number
  mediaSourceFps?: number
  captureCounter?: 'track' | 'media-source'
  bitrateBps: number | null
  retransmittedBps: number | null
  nackPerSecond: number | null
  pliPerSecond: number | null
  firPerSecond: number | null
  encodeMsPerFrame: number | null
  packetLossPercent: number | null
  roundTripTimeMs: number | null
  qualityLimitationDurations?: Partial<Record<'none' | 'cpu' | 'bandwidth' | 'other', number>>
  qualityLimitationReason?: string
}
