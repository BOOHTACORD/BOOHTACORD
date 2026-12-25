import { refusalFor, sameVoiceToken, watchableScreenSources } from './resolve'
import type { InvocationVerdict, ParticipantActionAuthority, ParticipantActionCommand, ParticipantActionInvocation, ParticipantActionRefusal } from './types'

const SESSION_BOUND: readonly ParticipantActionCommand[] = ['set-volume', 'restore-volume', 'reset-volume', 'kick-voice']
const VOICE_BOUND: readonly ParticipantActionCommand[] = ['set-volume', 'restore-volume', 'reset-volume']

function watchableSourceIds(authority: ParticipantActionAuthority): string[] {
  return watchableScreenSources(authority, authority.target.accountID).map((screen) => screen.id).sort()
}

// Sorted element-wise comparison: joining ids into one string is ambiguous when an id itself
// contains the separator, which would make two different source sets compare equal.
function sameSourceIds(captured: string[], current: string[]): boolean {
  return captured.length === current.length && captured.every((id, index) => id === current[index])
}

// Drift compares the scope captured when the menu opened against the world at invocation time:
// a menu opened before an account switch, a role change, a row shift, a session or room move or
// a replaced screen source never executes the old command, and it never shifts onto another
// participant. Refusals stay per command, so unrelated valid commands remain usable.
function driftFor(command: ParticipantActionCommand, captured: ParticipantActionAuthority, current: ParticipantActionAuthority): ParticipantActionRefusal | null {
  if (captured.actor.accountId !== current.actor.accountId) return 'account-changed'
  if (captured.target.self !== current.target.self) return 'target-changed'
  if (captured.target.accountID !== current.target.accountID) return 'target-changed'
  // The cold-directory handshake (issue #963 U09 B, Web profile follow-up): the existing directory
  // owner's lookup for the pinned account may still have been in flight when the menu opened, and
  // its settle — the recorded pending account going null → the owner's verified id — is the
  // verified owner completing, not identity drift. Any other userID movement, including a swapped
  // verified user or a dropped verification, stays drift exactly as before.
  const settled = captured.target.verificationPending === true && captured.target.userID === null && current.target.userID !== null
  if (captured.target.userID !== current.target.userID && !settled) return 'target-changed'
  if (SESSION_BOUND.includes(command)) {
    if (captured.target.sessionID !== current.target.sessionID) return 'session-changed'
    if (captured.room.activeChannelID !== current.room.activeChannelID) return 'room-changed'
  }
  if (command === 'kick-voice' && captured.actor.role !== current.actor.role) return 'role-changed'
  if (command === 'watch-screen' && !sameSourceIds(watchableSourceIds(captured), watchableSourceIds(current))) return 'source-changed'
  return null
}

/** Revalidates one command at invocation: opening (captured) eligibility first, then the
 * captured-vs-current drift, then eligibility against the current authority (room, role, source,
 * pending gates), and finally the held voice stamp against the owner's current issuance — a
 * caller that replaced both sides of the voice link cannot launder a stale token. `{ ok: true }`
 * only opens the path to the existing owner; confirmation, cancellation and server-side
 * authorization remain mandatory there and are never duplicated in this leaf. */
export function revalidateParticipantAction(invocation: ParticipantActionInvocation): InvocationVerdict {
  const { command, captured, current } = invocation
  const opening = refusalFor(command, captured)
  // The cold-directory handshake: an opening snapshot that recorded the existing directory owner's
  // lookup still in flight defers the DM command's opening gate to the drift and current checks —
  // the command reaches its owner only when the very same pinned account is verified by invocation
  // time. Every other opening refusal stays fatal.
  if (opening && !(command === 'open-dm' && opening === 'verification-pending')) return { ok: false, refusal: opening }
  const drift = driftFor(command, captured, current)
  if (drift) return { ok: false, refusal: drift }
  const refusal = refusalFor(command, current)
  if (refusal) return { ok: false, refusal }
  if (VOICE_BOUND.includes(command) && !sameVoiceToken(captured.voice.captured, current.voice.current)) return { ok: false, refusal: 'voice-token-stale' }
  return { ok: true }
}