import type { ParticipantVolumeRef } from '../../voice/participant_volume/types'

/** Command vocabulary and authority-snapshot inputs of the shared participant context menu
 * (issue #963): the commands that exist, the reasons one can be refused, and the snapshot every
 * eligibility and invocation gate reads. Type-only leaf with no runtime logic; types.ts
 * re-exports it unchanged so every consumer keeps the single participant_actions/types edge. */
export type ParticipantActionCommand =
  | 'open-profile'
  | 'open-dm'
  | 'watch-screen'
  | 'set-volume'
  | 'restore-volume'
  | 'reset-volume'
  | 'kick-voice'

export type ParticipantActionGroup = 'identity' | 'volume' | 'moderation'

/** Why a command is unavailable or an invocation was refused; `null` means allowed. */
export type ParticipantActionRefusal =
  | 'actor-unverified'
  | 'self-target'
  | 'unverified-target'
  /** The existing directory owner's identity lookup for the pinned target account is still in
   * flight: the command is not yet eligible, but the opening snapshot recorded a handshake whose
   * settle the invocation gate can still admit (issue #963 U09 B, Web profile follow-up). */
  | 'verification-pending'
  | 'viewer-not-administrator'
  | 'target-contradiction'
  | 'target-not-in-active-room'
  | 'room-contradiction'
  | 'no-watchable-source'
  | 'voice-token-unavailable'
  | 'voice-token-stale'
  | 'attempt-pending'
  | 'account-changed'
  | 'role-changed'
  | 'target-changed'
  | 'session-changed'
  | 'room-changed'
  | 'source-changed'

export interface ParticipantActor {
  accountId: string | null
  role: 'MEMBER' | 'ADMINISTRATOR'
}

export interface ParticipantTarget {
  self: boolean
  /** Verified account identity; `null` when the row carries no verified account. */
  accountID: string | null
  /** Verified profile user id for DM navigation; `null` while the profile is not verified. */
  userID: string | null
  /** True while the existing directory owner's identity lookup for this very target account is
   * still in flight: the menu may have opened before the directory settled (the cold-directory
   * handshake), so the invocation gate admits the owner's null → verified settle for the same
   * pinned account instead of freezing the target unverified. Absent/false for every other state;
   * it is never a reason to bypass verification — the settled id still comes from the owner. */
  verificationPending?: boolean
  /** Current voice session identity (SID) of the target; `null` outside a voice session. */
  sessionID: string | null
}

export interface ParticipantRoomLink {
  /** The actor's current active voice channel; `null` when disconnected. */
  activeChannelID: string | null
  /** The voice channel the target currently belongs to; `null` when outside a voice room. */
  targetChannelID: string | null
  /** Roster evidence that the target is present in the actor's current active room. */
  targetInActiveRoom: boolean
}

export interface ParticipantVoiceLink {
  /**
   * The U17 scoped target token captured when the menu opened; the open menu keeps holding this
   * exact stamp until it closes. At invocation time `current` authority must carry the same
   * captured stamp plus whatever token the existing volume owner issues right now.
   */
  captured: ParticipantVolumeRef | null
  /** The token the existing volume owner currently issues for the row, or `null`. */
  current: ParticipantVolumeRef | null
}

/** Structural subset of the existing ScreenViewerCard that watch eligibility reads; the owner
 * field mirrors the card's real `accountId` (a safe projection maps `undefined` to `null`). */
export interface ScreenSourceSummary {
  id: string
  accountId: string | null
  isLocal?: boolean
}

export interface ParticipantActionAuthority {
  actor: ParticipantActor
  target: ParticipantTarget
  room: ParticipantRoomLink
  voice: ParticipantVoiceLink
  /** Current screen sources as projected from the existing viewer owner's card set. */
  screens: readonly ScreenSourceSummary[]
  /** True while the existing kick owner has an attempt in flight for this target. */
  kickPending: boolean
}