import type { ParticipantVolumeRef, ParticipantVolumeTarget } from '../../voice/participant_volume/types'
import type {
  ParticipantActionAuthority,
  ParticipantActionCommand,
  ParticipantActionGroup,
  ParticipantActionModel,
  ParticipantActionRefusal,
  ParticipantTarget,
  ResolvedParticipantAction,
  ScreenSourceSummary,
} from './types'

const GROUPS: Record<ParticipantActionCommand, ParticipantActionGroup> = {
  'open-profile': 'identity',
  'open-dm': 'identity',
  'watch-screen': 'identity',
  'set-volume': 'volume',
  'restore-volume': 'volume',
  'reset-volume': 'volume',
  'kick-voice': 'moderation',
}

function present(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

function scopedToken(ref: ParticipantVolumeRef | null): ParticipantVolumeTarget | null {
  return ref !== null && typeof ref === 'object' ? ref : null
}

/** Two stamps are equal only when every scoped token field matches; a moved stamp (scope/source/
 * owner/session) is stale and must never be re-minted from whatever row is current. */
export function sameVoiceToken(a: ParticipantVolumeRef | null, b: ParticipantVolumeRef | null): boolean {
  const left = scopedToken(a)
  const right = scopedToken(b)
  return Boolean(left && right && left.accountId === right.accountId && left.id === right.id && left.scope === right.scope && left.source === right.source)
}

/** Watchable sources mirror the ScreenViewerCard's real field names and reject blank ids,
 * unverified owners and the actor's own local preview, which is never a watch target. */
export function watchableScreenSources(authority: ParticipantActionAuthority, accountID: string | null): ScreenSourceSummary[] {
  if (!present(accountID)) return []
  return authority.screens.filter((screen) => present(screen.id) && screen.accountId === accountID && screen.isLocal !== true)
}

// A target carrying the actor's account id without the self flag (or the self flag on a different
// account) is a false match: the snapshot contradicts itself, so no command may run. The userID
// namespace is never equated with the actor account id; only same-namespace evidence contradicts.
function targetContradiction(target: ParticipantTarget, actorAccountId: string | null): boolean {
  return present(target.accountID) && present(actorAccountId) && target.self !== (target.accountID === actorAccountId)
}

function voiceTokenRefusal(authority: ParticipantActionAuthority, accountID: string | null, sessionID: string | null): ParticipantActionRefusal | null {
  const captured = scopedToken(authority.voice.captured)
  const current = scopedToken(authority.voice.current)
  if (!captured || !current) return 'voice-token-unavailable'
  if (!sameVoiceToken(captured, current) || captured.accountId !== accountID || captured.id !== sessionID) return 'voice-token-stale'
  return null
}

/** The single eligibility source of truth for one command against one authority snapshot. */
export function refusalFor(command: ParticipantActionCommand, authority: ParticipantActionAuthority): ParticipantActionRefusal | null {
  const { actor, target, room } = authority
  if (!present(actor.accountId)) return 'actor-unverified'
  if (targetContradiction(target, actor.accountId)) return 'target-contradiction'
  if (target.self) return 'self-target'
  if (!present(target.accountID) && !present(target.userID)) return 'unverified-target'
  if (command === 'open-profile') return null
  // A DM target the existing directory owner has not verified stays refused; when the owner's
  // lookup for the pinned account is recorded as in flight (the cold-directory handshake), the
  // refusal names that waiting state instead of a settled unverified target — never a bypass.
  if (command === 'open-dm') return present(target.userID) ? null : target.verificationPending ? 'verification-pending' : 'unverified-target'
  if (command === 'watch-screen') return watchableScreenSources(authority, target.accountID).length > 0 ? null : 'no-watchable-source'
  // Voice-bound commands consume the room link; profile/DM/watch stay usable when the target
  // merely left voice or sits in another channel. A contradictory room link fails closed only for
  // the commands that read it.
  if (!room.targetInActiveRoom) return 'target-not-in-active-room'
  if (!present(room.activeChannelID) || room.targetChannelID !== room.activeChannelID) return 'room-contradiction'
  if (!present(target.accountID)) return 'unverified-target'
  if (command === 'kick-voice') {
    if (actor.role !== 'ADMINISTRATOR') return 'viewer-not-administrator'
    if (!present(target.sessionID)) return 'unverified-target'
    if (authority.kickPending) return 'attempt-pending'
    return null
  }
  return voiceTokenRefusal(authority, target.accountID, target.sessionID)
}

/** Resolves the shared menu model in the issue's order: identity actions, the "sound only for
 * me" form group, then moderation behind the separator. Refused commands stay present with their
 * reason so every entry point renders the same resolved set. */
export function resolveParticipantActions(authority: ParticipantActionAuthority): ParticipantActionModel {
  const resolve = (command: ParticipantActionCommand): ResolvedParticipantAction => ({
    command,
    group: GROUPS[command],
    refusal: refusalFor(command, authority),
  })
  return {
    identity: (['open-profile', 'open-dm', 'watch-screen'] as const).map(resolve),
    volume: (['set-volume', 'restore-volume', 'reset-volume'] as const).map(resolve),
    moderation: (['kick-voice'] as const).map(resolve),
  }
}