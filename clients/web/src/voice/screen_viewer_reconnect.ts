import type { ScreenViewerStream } from './screen_viewer_types'

interface ReconnectIntent {
  accountId: string
  ownerLeaseId: string
  participantId: string
  trackSid: string
}

interface ReconnectHost {
  suspend(): void
  releaseHeld(): void
  restore(stream: ScreenViewerStream): void
}

// LiveKit removes the old remote publications in the same dispatch turn as
// Reconnecting. Hold that removal only when the room confirms a full restart.
export class ScreenViewerReconnectGuard {
  private pending: ReconnectIntent | null = null
  private reconnecting = false

  constructor(private readonly host: ReconnectHost) {}

  get hasPending(): boolean { return this.pending !== null }
  get suspended(): boolean { return this.pending !== null && this.reconnecting }

  noteReconnecting(): void {
    if (this.reconnecting) return
    this.reconnecting = true
    if (this.pending) this.host.suspend()
  }

  noteReconnected(streams: ScreenViewerStream[]): void {
    const pending = this.pending
    const wasReconnecting = this.reconnecting
    this.pending = null
    this.reconnecting = false
    if (!pending) return
    const match = wasReconnecting ? streams.find(stream => matchesReconnectIntent(stream, pending)) : undefined
    if (match) this.host.restore(match)
    else this.host.releaseHeld()
  }

  noteDisconnected(): void {
    const pending = this.pending
    this.reconnecting = false
    this.pending = null
    if (pending) this.host.releaseHeld()
  }

  cancel(): void { this.pending = null }

  intercept(previous: ScreenViewerStream): boolean {
    if (this.pending) return true
    const { accountId, ownerLeaseId, participantId } = previous
    const { trackSid } = previous.video
    if (!accountId || !ownerLeaseId || !trackSid) return false
    const intent = { accountId, ownerLeaseId, participantId, trackSid }
    this.pending = intent
    if (this.reconnecting) this.host.suspend()
    else queueMicrotask(() => {
      if (this.pending !== intent || this.reconnecting) return
      this.pending = null
      this.host.releaseHeld()
    })
    return true
  }
}

function matchesReconnectIntent(stream: ScreenViewerStream, intent: ReconnectIntent): boolean {
  return !stream.isLocal && stream.participantId === intent.participantId && stream.accountId === intent.accountId &&
    stream.ownerLeaseId === intent.ownerLeaseId && stream.video.trackSid === intent.trackSid
}
