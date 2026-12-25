import { computed, ref } from 'vue'
import { rosterAuthority } from './authority'
import { useRosterKickAttempt } from './roster_kick_attempt'
import { useRosterRowEntries } from './roster_row_entries'
import { useVerificationHandshake } from './verification_handshake'
import { useRosterWatchGuard, type RosterWatchScreenOptions } from './watch_screen'
import type { ParticipantActionAuthority } from '../participant_actions/types'
import type { ParticipantMenuAnchor, ParticipantMenuTargetRef } from '../participant_menu/menu_surface'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

/** The exposed handle of the accepted ParticipantMenu surface; this composition only opens it. */
export interface RosterMenuHandle { open: (anchor: ParticipantMenuAnchor) => void }

export interface RosterParticipantMenuOptions extends RosterWatchScreenOptions {
  participants: () => VoiceVolumeParticipant[]
  activeChannelID: () => string | null
  accountID: () => string | undefined
  role: () => 'MEMBER' | 'ADMINISTRATOR'
  modal: () => boolean
  /** Whether the existing screen viewer owner is mounted now and can accept a watch dispatch; the
   * shared resolver offers watch-screen only while this holds (issue #963 U09 B cross-view
   * follow-up), so a DM or an open panel view never offers a command against a missing owner. */
  watchOwnerReady: () => boolean
  /** The existing directory owner's verified profile user id for the row, or `null`. */
  verifiedUserID: (accountID: string) => string | null
  /** Warms the existing directory owner's identity lookup; never a second API path. The wiring
   * returns the lookup promise when it has one, so the composition can record the cold-directory
   * handshake: the owner's settle is the verified owner completing, not identity drift. */
  ensureVerified: (accountID: string) => void | Promise<void>
  /** The directory owner's display name for the selected target outside the voice roster, so the
   * menu keeps the person's real identity when no roster row carries it (packet 7 profile entry). */
  directoryName?: (accountID: string) => string | null
  openProfile: (accountID: string, initiator: HTMLElement | null) => void; openDM: (userID: string) => void
  setVolume: (participant: VoiceVolumeParticipant, volume: number) => void; restoreVolume: (participant: VoiceVolumeParticipant) => void; resetVolume: (participant: VoiceVolumeParticipant) => void
}

/** Roster-side composition of the accepted participant menu (issue #963 U09 B): it owns only the menu's UI-local
 * state and delegates every command to its existing owner — directory identity, U17 volume stamps, the #956 kick owner — and the watch guard and the kick-attempt wiring to their cohesive leaves. Mints no store, copies no state. */
export function useRosterParticipantMenu(options: RosterParticipantMenuOptions) {
  const menu = ref<RosterMenuHandle | null>(null), targetID = ref<string | null>(null), lastInitiator = ref<HTMLElement | null>(null), watchGuard = useRosterWatchGuard({ rowFor: liveRow, activeChannelID: options.activeChannelID, screenSources: options.screenSources, dispatch: options.watchScreen })
  // The row/tree entry edge (trigger registry + the three row entries) lives in its cohesive leaf
  // and forwards to this composition's single open path; the handshake record is the profile
  // origin's cold-directory admission state (verification_handshake leaf).
  const { rowTriggers, registerTrigger, contextmenuRow, keydownRow, triggerClick } = useRosterRowEntries(openWith)
  const handshake = useVerificationHandshake()

  function liveRow(accountID: string | null | undefined): VoiceVolumeParticipant | null {
    return accountID ? options.participants().find((candidate) => candidate.accountId === accountID) ?? null : null
  }
  // The destructive attempt lives in its cohesive leaf: it owns the kicked-row state and wires the
  // #956 kick owner with the attempt fence; this composition only feeds it its live sources.
  const kickAttempt = useRosterKickAttempt({ liveRow, accountID: options.accountID, role: options.role, activeChannelID: options.activeChannelID, modal: options.modal, initiatorFor: (accountID) => rowTriggers.get(accountID) ?? lastInitiator.value })

  const menuRow = computed(() => liveRow(targetID.value))
  const menuName = computed(() => menuRow.value?.name || (targetID.value ? (options.directoryName?.(targetID.value) ?? '') : '') || 'Участник'), menuVolume = computed(() => menuRow.value?.volume ?? 100)

  function authority(): ParticipantActionAuthority {
    const row = menuRow.value
    const verified = targetID.value ? options.verifiedUserID(targetID.value) : null
    return rosterAuthority({
      actorAccountId: options.accountID(), actorRole: options.role(), row, activeChannelID: options.activeChannelID(),
      // The identity stays the directory owner's for the selected target — the roster row or the
      // open profile popover's person alike (issue #963 U09 B, Web packet 7) — while the row
      // remains the only source of the session, room and stamp facts inside the builder.
      targetAccountID: targetID.value,
      verifiedUserID: verified,
      // The handshake is recorded only by the profile-origin opening, only while the owner's
      // lookup for the very selected target is still in flight and the verified id is honestly
      // absent; the settle clears it. The roster, tree and card openings record nothing.
      verificationPending: handshake.pendingFor.value !== null && handshake.pendingFor.value === targetID.value && verified === null,
      kickPending: kickAttempt.kickPending.value, screenSources: options.screenSources,
      watchOwnerReady: options.watchOwnerReady,
    })
  }

  function openWith(accountID: string | null, anchor: ParticipantMenuAnchor, profileOrigin = false): void {
    if (!accountID) return
    targetID.value = accountID; watchGuard.capture(accountID)
    lastInitiator.value = anchor.initiator
    // The cold-directory handshake is the profile origin's alone (issue #963 U09 B boundary
    // follow-up): only the open profile popover's entry records the directory owner's warmed
    // lookup, so the snapshot admits the owner's settle (null → verified for this very account).
    // The roster, tree and card openings keep their accepted contract — a late verification
    // stays a refusal until the menu is reopened, never a same-session settle.
    const verified = options.verifiedUserID(accountID) !== null
    const lookup = options.ensureVerified(accountID)
    handshake.begin(profileOrigin && !verified ? accountID : null, lookup)
    menu.value?.open(anchor)
  }

  /** Card-side entries (issue #963 U09 B, Web packet 5) hand a ready opening anchor built at the
   * card; the single open path stays openWith — no second menu authorization, no copied state. */
  function openFromAnchor(participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): void { openWith(participant.accountId ?? null, anchor) }

  /** The profile popover's own entry (issue #963 U09 B, Web packet 7) hands the open profile's
   * person to the very same open path — the one profile-origin opening, so the cold-directory
   * handshake record is this entry's alone. */
  function openFromPopover(accountID: string | null, anchor: ParticipantMenuAnchor): void { openWith(accountID, anchor, true) }

  function openProfileFromMenu(target: ParticipantMenuTargetRef): void { const captured = lastInitiator.value; options.openProfile(target.accountID, captured?.isConnected ? captured : rowTriggers.get(target.accountID) ?? null) }
  function openDmFromMenu(userID: string): void { options.openDM(userID) }
  function setVolumeFromMenu(percent: number): void { const row = menuRow.value; if (row) options.setVolume(row, percent) }
  function restoreVolumeFromMenu(): void { const row = menuRow.value; if (row) options.restoreVolume(row) }
  function resetVolumeFromMenu(): void { const row = menuRow.value; if (row) options.resetVolume(row) }

  return {
    menu, authority, menuName, menuVolume, contextmenuRow, keydownRow, triggerClick, registerTrigger, openFromAnchor, openFromPopover, openProfileFromMenu, openDmFromMenu,
    setVolumeFromMenu, restoreVolumeFromMenu, resetVolumeFromMenu, watchScreenFromMenu: watchGuard.watchScreenFromMenu, ...kickAttempt,
  }
}