import { screenCaptureSupported } from './screen_capture_support'

export type CaptureCapability = 'available' | 'unavailable' | 'unknown'
export type ReceivedTrackState = 'present' | 'absent' | 'unknown'

export interface BrowserScreenCaptureCapabilities {
  viewer: 'available'
  video: Exclude<CaptureCapability, 'unknown'>
  audio: 'unknown'
  // #965 U18 B packet 6: the Web capture plan always requests audio (screen_publisher/plan.ts),
  // so the pre-selection mapping carries that request as its own fact — a request, never a grant
  // or a browser-support claim (ADR-018: native capture does not promise system audio). Whether
  // audio is actually delivered stays unknown until the source is selected and observed through
  // the received tracks.
  audioRequested: boolean
  sourceSelected: false
}

export interface ObservedScreenCaptureTracks {
  video: ReceivedTrackState
  audio: ReceivedTrackState
  sourceSelected: true
}

export function browserScreenCaptureCapabilities(
  userAgent?: string,
  mediaDevices?: { getDisplayMedia?: unknown },
): BrowserScreenCaptureCapabilities {
  const supported = screenCaptureSupported(userAgent, mediaDevices)
  return { viewer: 'available', video: supported ? 'available' : 'unavailable', audio: 'unknown', audioRequested: supported, sourceSelected: false }
}

export function observedScreenCaptureTracks(tracks: { videoTrack: boolean | null; audioTrack: boolean | null }): ObservedScreenCaptureTracks {
  return {
    video: receivedTrackState(tracks.videoTrack),
    audio: receivedTrackState(tracks.audioTrack),
    sourceSelected: true,
  }
}

function receivedTrackState(present: boolean | null): ReceivedTrackState {
  return present === null ? 'unknown' : present ? 'present' : 'absent'
}
