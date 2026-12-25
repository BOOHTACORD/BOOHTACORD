import type { ParticipantActionAuthority, ScreenSourceSummary } from '../participant_actions/types'
import type { ScreenViewerCard } from '../../voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

/**
 * Live authority builder for the actual active voice roster (issue #963 U09 B, Web packet 3).
 * It reads one roster row and the current panel state on every call — no store, no copied
 * profile, volume or voice state — so the shared menu's captured-versus-current drift fence
 * sees the real world at dispatch time. The identity source stays the existing member
 * directory owner. The screen list is a projection of the existing viewer owner's current card
 * set (packet 4): only remote cards carrying this very row's account and live session, so
 * watch-screen offers a real permitted source and refuses honestly — never inventing one —
 * while ended, inaccessible or removed streams simply never enter the owner's set. Neither do
 * sources while the owner itself is unmounted (issue #963 U09 B cross-view follow-up): a direct
 * message or an open panel view owns the screen, the dispatch edge holds no viewer, and the
 * shared resolver offers nothing rather than consume a missing owner silently.
 */
export interface RosterAuthorityInput {
  /** The actor's account id as the panel currently knows it; `undefined` while unverified. */
  actorAccountId: string | undefined
  /** The actor's current live role; a revoked role must refuse the moderation command. */
  actorRole: 'MEMBER' | 'ADMINISTRATOR'
  /** The live roster row the menu targets; `null` when the row is gone from the roster. */
  row: VoiceVolumeParticipant | null
  /** The actor's current active voice channel id; `null` while disconnected. */
  activeChannelID: string | null
  /** The server-verified profile user id of the target row, or `null` while unverified. */
  verifiedUserID: string | null
  /** True while the existing kick owner has an attempt in flight for this target. */
  kickPending: boolean
  /** The viewer owner's current screen card set; the projection reads only this row's source. */
  screenSources: () => ScreenViewerCard[]
  /** Whether the existing screen viewer owner is mounted now and can accept a watch dispatch;
   * `false` while a DM or an open panel view owns the screen and no viewer exists to receive it. */
  watchOwnerReady: () => boolean
  /** The menu's selected target account id — the roster row's or the open profile popover's
   * person (issue #963 U09 B, Web packet 7): a directory member outside the roster keeps the
   * directory-verified identity in the authority while the row stays the only source of the
   * session, room and voice-stamp facts. `null` when nothing is selected. */
  targetAccountID?: string | null
  /** True while the existing directory owner's identity lookup for the selected target account is
   * still in flight (the cold-directory handshake, issue #963 U09 B profile follow-up): the menu
   * may have opened before the directory settled, so the invocation gate admits the owner's
   * null → verified settle for this very account. Absent/false for every other state. */
  verificationPending?: boolean
}

/** The row's watchable sources, projected only while the actor holds an active room and the real
 * screen viewer owner can accept the dispatch: the owner's live remote cards matching the row's
 * verified account and current session, each with a real id. */
function rosterScreens(input: RosterAuthorityInput): ScreenSourceSummary[] {
  const row = input.row
  if (!row?.accountId || !input.activeChannelID) return []
  if (!input.watchOwnerReady()) return []
  return input.screenSources()
    .filter((card) => card.accountId === row.accountId && card.participantId === row.id && card.isLocal !== true && card.id.trim() !== '')
    .map((card) => ({ id: card.id, accountId: card.accountId ?? null }))
}

export function rosterAuthority(input: RosterAuthorityInput): ParticipantActionAuthority {
  const accountID = input.row?.accountId ?? input.targetAccountID ?? null
  return {
    actor: { accountId: input.actorAccountId ?? null, role: input.actorRole },
    target: {
      self: Boolean(accountID) && accountID === input.actorAccountId,
      accountID,
      userID: accountID ? input.verifiedUserID : null,
      verificationPending: accountID ? input.verificationPending : undefined,
      sessionID: input.row?.id ?? null,
    },
    room: {
      activeChannelID: input.activeChannelID,
      targetChannelID: input.row ? input.activeChannelID : null,
      targetInActiveRoom: Boolean(input.row),
    },
    // Both sides carry the row's own render-bound U17 stamp; the menu copies it at opening and
    // the volume owner's admission rechecks the identical stamp at invocation.
    voice: { captured: input.row?.token ?? null, current: input.row?.token ?? null },
    screens: rosterScreens(input),
    kickPending: input.kickPending,
  }
}