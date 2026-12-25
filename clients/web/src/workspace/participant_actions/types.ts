import type {
  ParticipantActionAuthority,
  ParticipantActionCommand,
  ParticipantActionGroup,
  ParticipantActionRefusal,
} from './command_authority'

/**
 * Shared participant context menu (issue #963): one model of the commands available for a
 * participant, identical from the channel tree, member list, profile card and screen viewer.
 * This leaf only decides eligibility and revalidates at invocation time; every command stays
 * owned by its existing owner (profile trigger, DM navigation, screen viewer, U17 volume
 * controls, kick flow). It mints no store, no gain state and no moderation state of its own.
 */
export type {
  ParticipantActionAuthority,
  ParticipantActionCommand,
  ParticipantActionGroup,
  ParticipantActionRefusal,
  ParticipantActor,
  ParticipantRoomLink,
  ParticipantTarget,
  ParticipantVoiceLink,
  ScreenSourceSummary,
} from './command_authority'

export interface ResolvedParticipantAction {
  command: ParticipantActionCommand
  group: ParticipantActionGroup
  refusal: ParticipantActionRefusal | null
}

export interface ParticipantActionModel {
  identity: readonly ResolvedParticipantAction[]
  volume: readonly ResolvedParticipantAction[]
  moderation: readonly ResolvedParticipantAction[]
}

export interface ParticipantActionInvocation {
  command: ParticipantActionCommand
  /** Authority captured when the menu opened (or when confirmation was accepted). */
  captured: ParticipantActionAuthority
  /** Authority as it stands at the moment of invocation. */
  current: ParticipantActionAuthority
}

/** `{ ok: true }` opens the path to the existing command owner, which still applies its own
 * confirmation, cancellation and server-side authorization; it never executes anything itself. */
export type InvocationVerdict = { ok: true } | { ok: false; refusal: ParticipantActionRefusal }