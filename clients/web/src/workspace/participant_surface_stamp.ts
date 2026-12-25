// The entry's captured identity for the participant-surface hand-off (issue #963 U09 B): the session
// stamp and the world admission are value copies taken before the reveal, because the roster owner may
// replace the row or mutate the very row in place and the world may move mid-reveal — only the copied
// fields prove the target session and the admitted world at hand-off. This leaf owns the copies and
// the field equality; the bridge owns when a mismatch refuses.
import type { ParticipantVolumeTarget, VoiceVolumeParticipant } from '../voice/participant_volume/types'

/** The entry's session stamp as a value copy taken before the reveal: the roster owner may replace
 * the row or mutate the very row in place, so only copied fields prove the target session. */
export interface SessionStamp { id: string; token: ParticipantVolumeTarget | null }

/** The world the entry was admitted under — the simple captured admission primitives the hand-off
 * re-validates against the live world: the actor account and the active room endpoint. */
export interface Admission { actor: string | null; room: string | null }

export function stampOf(participant: VoiceVolumeParticipant): SessionStamp {
  return { id: participant.id, token: participant.token ? { ...participant.token } : null }
}

/** The entry's world admission, captured before the reveal as simple value primitives: the actor
 * account the root presents and the connection's active room endpoint. Phase is not captured —
 * only the current phase can disqualify a hand-off. An unknown actor (`null`/`undefined`) is
 * captured as `null`: the hand-off guard fails closed rather than admit under no actor. */
export function admissionOf(actor: string | null | undefined, room: string | null): Admission {
  return { actor: actor ?? null, room }
}

export function sameToken(a: ParticipantVolumeTarget | null | undefined, b: ParticipantVolumeTarget | null | undefined): boolean {
  if (!a || !b) return Boolean(a) === Boolean(b)
  return a.id === b.id && a.accountId === b.accountId && a.scope === b.scope && a.source === b.source
}