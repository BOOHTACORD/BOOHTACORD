import type { ParticipantVolumeRef, VoiceVolumeParticipant } from './types'

export interface ParticipantVolumeGuard {
  setParticipantVolume(ref: ParticipantVolumeRef, percent: number): void
  restoreParticipantVolume(ref: ParticipantVolumeRef): void
  resetParticipantVolume(ref: ParticipantVolumeRef): void
}

// The view stamps every rendered row with an immutable target at render time; an action passes
// that stamp through untouched. A row the view never stamped, or one whose stamp the guarded
// admission no longer accepts, refuses the action instead of re-minting from whatever epoch or
// account is current at invocation time.
export function createParticipantVolumeSurfaceActions(guard: () => ParticipantVolumeGuard) {
  function target(participant: VoiceVolumeParticipant): ParticipantVolumeRef | null {
    return participant.token ?? null
  }
  return {
    set(participant: VoiceVolumeParticipant, percent: number): void {
      const bound = target(participant)
      if (bound) guard().setParticipantVolume(bound, percent)
    },
    restore(participant: VoiceVolumeParticipant): void {
      const bound = target(participant)
      if (bound) guard().restoreParticipantVolume(bound)
    },
    reset(participant: VoiceVolumeParticipant): void {
      const bound = target(participant)
      if (bound) guard().resetParticipantVolume(bound)
    },
  }
}