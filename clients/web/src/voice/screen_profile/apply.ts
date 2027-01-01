import { cancelPending, whenActive } from './monitor_scaling/activation'
import { scaledOutput, stopScaling, textureCeiling } from './monitor_scaling/session'
import { profileDimensions, screenProfile, type ScreenProfile } from './policy'
import { abortProfile, sameBinding, trackBinding, type ProfileTrack } from './types'

// Windows Chromium can discard display frames before WebRTC samples them.
// Only allow extra source frames behind a known, single 1080p60 RTP cap.
const motionInputs = new WeakSet<ProfileTrack['mediaStreamTrack']>()
const motionCeiling = 90

export function captureCeiling(track: ProfileTrack, profile: ScreenProfile): number {
  return profile === 'P1080_60' && motionInputs.has(track.mediaStreamTrack)
    ? (scaledOutput(track.mediaStreamTrack) ? textureCeiling : motionCeiling) : screenProfile(profile).frameRate
}

function cappedMotionSender(track: ProfileTrack): boolean {
  const layers = track.sender?.getParameters().encodings
  const layer = layers?.length === 1 ? layers[0] : undefined
  return layer?.active !== false && layer?.maxFramerate === 60 &&
    (layer.scaleResolutionDownBy ?? 1) === 1 && layer.maxBitrate !== undefined &&
    layer.maxBitrate > 0 && layer.maxBitrate <= screenProfile('P1080_60').bitrate
}

// getDisplayMedia rejects mandatory constraints. Request the motion cadence only
// on the selected display track, after the picker, without changing RTP limits.
async function applyCaptureLimits(
  track: ProfileTrack,
  profile: ScreenProfile,
  initial: boolean,
  current: () => boolean,
): Promise<void> {
  const { frameRate } = screenProfile(profile)
  const capture = track.mediaStreamTrack
  const settings = capture.getSettings()
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const motion = frameRate === 60 && /Windows NT/.test(agent) && /Chrome\//.test(agent) &&
    (settings.displaySurface === 'window' || settings.displaySurface === 'monitor')
  if (initial && !motion) return

  const dimensions = profileDimensions(profile, settings)
  const limits = {
    width: { max: dimensions.width }, height: { max: dimensions.height },
    frameRate: { ideal: frameRate, max: frameRate },
  }
  if (motion && profile === 'P1080_60' && cappedMotionSender(track)) {
    try {
      await capture.applyConstraints({
        ...limits, frameRate: { min: frameRate, ideal: motionCeiling, max: motionCeiling },
      })
      motionInputs.add(capture)
      return
    } catch {
      if (!current()) throw abortProfile()
    }
  }
  motionInputs.delete(capture)
  if (motion) {
    try {
      await capture.applyConstraints({ ...limits, frameRate: { ...limits.frameRate, min: frameRate } })
      return
    } catch (error) {
      // The initial LiveKit capture is already valid if this optional request fails.
      if (initial) return
      if (!current()) throw abortProfile()
      if (!(error instanceof Error) || !['OverconstrainedError', 'NotSupportedError', 'TypeError'].includes(error.name)) throw error
    }
  }
  await capture.applyConstraints(limits)
}

export async function tuneInitialCapture(track: ProfileTrack, profile: ScreenProfile): Promise<void> {
  const binding = trackBinding(track)
  if (sameBinding(track, binding)) {
    const current = () => sameBinding(track, binding)
    await applyCaptureLimits(track, profile, true, current)
    if (profile === 'P1080_60' && motionInputs.has(binding.capture) && binding.sender) {
      await whenActive(track, current, () => cappedMotionSender(track))
    }
  }
}

export async function applyScreenProfile(track: ProfileTrack, profile: ScreenProfile, current: () => boolean = () => true): Promise<void> {
  const binding = trackBinding(track), target = screenProfile(profile)
  const valid = () => current() && sameBinding(track, binding)
  if (!valid()) throw abortProfile()
  cancelPending(binding.capture)
  await stopScaling(binding.capture)
  if (!valid()) throw abortProfile()
  await applyCaptureLimits(track, profile, false, valid)
  if (!valid()) throw abortProfile()
  if ('contentHint' in binding.capture) binding.capture.contentHint = target.frameRate === 60 ? 'motion' : 'text'
  if (!valid()) throw abortProfile()
}
