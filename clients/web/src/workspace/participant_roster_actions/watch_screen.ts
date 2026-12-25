import { findParticipantScreen } from '../../voice/find_participant_screen'
import type { ScreenViewerCard } from '../../voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

/**
 * The roster's single safe watch choice (issue #963 U09 B, Web packet 4). The shared drift fence
 * cannot see the voice session for watch-screen, so the composition holds the opening session and
 * room stamps and this leaf refuses a dispatch whose world moved: a replaced row, a switched
 * session or room, a missing active room (even when a newer publication reused the very source
 * id), a local or foreign-account source and a choice the menu never emitted. The accepted choice is the very
 * card the participant-card preview selects for the row's live session — the same
 * `findParticipantScreen` selection — so every surface watches one consistent source. It copies
 * no media state and reaches no owner itself; the caller forwards the single id exactly once.
 */
export interface RosterWatchGuard {
  /** The targeted row's session id captured when the menu opened; `null` without a live row. */
  session: string | null
  /** The actor's active voice channel id captured when the menu opened. */
  channel: string | null
}

export interface RosterWatchSourceInput {
  /** The live roster row the open menu targets; `null` once the row left the roster. */
  row: VoiceVolumeParticipant | null
  /** The opening stamps the dispatch is revalidated against. */
  guard: RosterWatchGuard
  /** The actor's current active voice channel id; `null` while disconnected. */
  activeChannelID: string | null
  /** The viewer owner's current card set — the same set the participant cards preview. */
  screenSources: () => ScreenViewerCard[]
  /** The source ids the menu emitted after its own drift fence accepted the command. */
  sourceIDs: readonly string[]
}

/** The one verified source id for the dispatch, or `null` when any guard refuses it; the actor's
 * current active room must exist for the choice to count, even when the opening stamp carried none. */
export function resolveRosterWatchSource(input: RosterWatchSourceInput): string | null {
  const { row, guard } = input
  if (!row?.accountId) return null
  if (row.id !== guard.session) return null
  if (!input.activeChannelID || input.activeChannelID !== guard.channel) return null
  const chosen = findParticipantScreen(input.screenSources(), row.id)
  if (!chosen || chosen.isLocal || chosen.accountId !== row.accountId) return null
  return input.sourceIDs.includes(chosen.id) ? chosen.id : null
}

/** The watch-screen edges of the roster composition's owner API (issue #963 U09 B, Web packet 4): the
 * viewer owner's card projection in and the single verified choice out. The roster composition extends
 * this without changing the owner contract; the guard and its dispatch live together here. */
export interface RosterWatchScreenOptions {
  /** The viewer owner's current card set; the roster projects and selects only this row's source. */
  screenSources: () => ScreenViewerCard[]
  /** Forwards the single verified watch choice to the existing screen owner, exactly once. */
  watchScreen: (sourceID: string) => void
}

export interface RosterWatchGuardDeps {
  /** The roster's live row lookup; the guard re-derives the targeted row at dispatch and never copies it. */
  rowFor: (accountID: string | null | undefined) => VoiceVolumeParticipant | null
  /** The actor's current active voice channel id; `null` while disconnected. */
  activeChannelID: () => string | null
  /** The viewer owner's current card set — the same set the participant cards preview. */
  screenSources: () => ScreenViewerCard[]
  /** The existing screen owner's single-choice hand-off; called exactly once per accepted dispatch. */
  dispatch: (sourceID: string) => void
}

/** The opening/dispatch watch guard (issue #963 U09 B, Web packet 4): the composition captures the
 * targeted row's live session and the actor's room before the menu opens; the single dispatch is
 * revalidated against the live world and the opening stamps, and only the one resolved source id
 * reaches the existing screen owner. The shared fence cannot see the session for watch-screen, so a
 * switched session or room refuses here even when a newer publication reused the very source id. The
 * guard holds no copy of the row, profile, volume or voice state — only the stamps and the row's id. */
export function useRosterWatchGuard(deps: RosterWatchGuardDeps) {
  let captured: RosterWatchGuard & { accountID: string } = { accountID: '', session: null, channel: null }
  /** Captures the live session and the actor's room before the menu opens. */
  function capture(accountID: string): void {
    captured = { accountID, session: deps.rowFor(accountID)?.id ?? null, channel: deps.activeChannelID() }
  }
  /** Forwards the one verified choice to the existing screen owner, exactly once, or refuses silently. */
  function watchScreenFromMenu(sourceIDs: readonly string[]): void {
    const sourceID = resolveRosterWatchSource({ row: deps.rowFor(captured.accountID), guard: captured, activeChannelID: deps.activeChannelID(), screenSources: deps.screenSources, sourceIDs })
    if (sourceID === null) return
    deps.dispatch(sourceID)
  }
  return { capture, watchScreenFromMenu }
}