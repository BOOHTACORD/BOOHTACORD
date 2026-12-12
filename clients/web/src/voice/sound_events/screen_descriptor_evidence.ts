import { parseScreenDescriptor, SCREEN_DESCRIPTOR_ATTRIBUTE } from '../screen_profile_metadata/descriptor'
import { screenDescriptorMetadataEnabled } from '../screen_profile_metadata/enabled'
import type { ScreenShareDescriptorV1 } from '../screen_profile_metadata/types'

export interface ScreenDescriptorEvidenceOptions {
  descriptorMetadataEnabled?: boolean
  originId?: string
}

export interface ScreenDescriptorFloor {
  session: string
  generation: number
}

// Sender-backed screen descriptor reading and freshness verification for voice sound-event resolution.
// Only an owner-verified 'sharing' descriptor attests the publisher's live session: the runtime writes
// 'sharing' while publishing and overwrites with 'idle' on clear(), so a genuine new start can still
// expose the previous session's idle attribute before its own descriptor lands. Parsing stays behind
// the existing registry parser with its origin/room/account scope constraints.
export function createScreenDescriptorEvidence(options: ScreenDescriptorEvidenceOptions = {}, roomName: () => string | undefined) {
  const enabled = options.descriptorMetadataEnabled ?? screenDescriptorMetadataEnabled()
  const originId = options.originId ?? (typeof window === 'undefined' ? '' : window.location.origin)
  const descriptorOf = (attributes: Record<string, string> | undefined, account: string): ScreenShareDescriptorV1 | undefined => {
    if (!enabled) return undefined
    const descriptor = parseScreenDescriptor(attributes?.[SCREEN_DESCRIPTOR_ATTRIBUTE], { originId, roomId: roomName() ?? '', accountId: account })
    return descriptor?.publisher_state === 'sharing' ? descriptor : undefined
  }
  // Freshness rule for a changed track: accept only a descriptor that clears the floor (a genuinely new
  // session) or carries a newer generation (a confirmed replacement). Unchanged or older evidence is not
  // affirmative continuity, so the cue stays deferred.
  const isFresh = (candidate: ScreenShareDescriptorV1, floor: ScreenDescriptorFloor): boolean =>
    candidate.scope.media_session_id !== floor.session || candidate.scope.publication_generation > floor.generation
  return { descriptorOf, isFresh }
}