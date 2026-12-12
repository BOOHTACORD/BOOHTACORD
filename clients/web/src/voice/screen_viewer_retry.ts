import type { ScreenViewerMediaBinding } from './screen_viewer_media_binding'
import type { ScreenViewerPublication, ScreenViewerStream } from './screen_viewer_types'

export class ScreenViewerRetry {
  private manualUsed = false
  private readonly automatic = new WeakSet<ScreenViewerPublication>()
  private failedTrackSid: string | null = null

  get failed(): boolean { return this.failedTrackSid !== null }

  reset(): void {
    this.manualUsed = false
    this.failedTrackSid = null
  }

  record(stream: ScreenViewerStream | null, sid: string, participant: string, failed: boolean): boolean {
    if (!stream || stream.isLocal || stream.participantId !== participant || stream.video.trackSid !== sid) return false
    if (!failed && this.failedTrackSid !== sid) return false
    this.failedTrackSid = failed ? sid : null
    return true
  }

  retry(
    video: ScreenViewerPublication,
    media: ScreenViewerMediaBinding,
    element: HTMLVideoElement | null,
    automatic: boolean,
    advance: () => void,
  ): boolean {
    if (automatic ? this.automatic.has(video) : this.manualUsed) return false
    const attached = media.reattachVideo(video.track ?? null, element)
    if (!attached && !video.setSubscribed) return false
    if (automatic) this.automatic.add(video)
    else this.manualUsed = true
    this.failedTrackSid = null
    advance()
    if (!attached) {
      video.setSubscribed!(false)
      video.setSubscribed!(true)
    }
    return true
  }
}
