// Admit only a current roster member, then check again after revealing the shared members drawer.
// A connected participant also needs the same room and session stamp. A guild preview can open
// a public member profile without joining that room. Refused entries unwind only their own drawer.
import type { VoiceConnectionState } from '../voice/connection_state/types'
import type { ParticipantVolumeTarget, VoiceVolumeParticipant } from '../voice/participant_volume/types'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'
import { admissionOf, sameToken, stampOf, type Admission, type SessionStamp } from './participant_surface_stamp'
import { createSurfaceDrawerSession, type SurfaceDrawerSessionDeps } from './participant_surface_drawer'

/** The persistent-mount predicate: the members panel — the menu, the profile popover and the kick
 * feedback's only visible surface — mounts outside a direct message with no panel open. The root's
 * v-if keeps the literal predicate (design contract); the bridge's refusal and the root's temporary
 * presentation both read this very predicate. Tree entry availability no longer reads it (packet 6
 * views): the rows stay real and authorized in every view and the boundary presents the surface. */
export function isParticipantSurfaceMounted(selectedDirectMessage: { id: string } | null, activePanel: string): boolean {
  return !selectedDirectMessage && activePanel === 'none'
}

/** The panel's exposed single-owner entry points; the bridge never opens a surface any other way. */
export interface ParticipantSurfacePanel {
  openParticipantMenuFromAnchor(participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): void
  openGuildProfile?(accountID: string, initiator: HTMLElement): void
  openVoiceProfileFromCard(accountID: string, initiator: HTMLElement | null): void
}

export interface ParticipantSurfaceBridgeDeps extends SurfaceDrawerSessionDeps {
  panel: () => ParticipantSurfacePanel | null
  hasRosterMember?: (channel: string, accountId: string) => boolean
  roster: () => VoiceVolumeParticipant[]
  surfaceMounted: () => boolean
  /** The root's temporary presentation request (issue #963 U09 B packet 6 views): while the view
   * unmounts the persistent surface, the composition boundary presents the very same panel once —
   * temporarily and reachable — and reports whether the surface is presented. Called only while the
   * surface is unmounted; `false` refuses the entry before any side effect, exactly as before. The
   * entry resolves its captured roster row first: the presentation activates only for a target that
   * exists, so a refusal before the drawer session can never strand it active without an owner. */
  requestSurface: () => boolean
  /** The actor account the root currently presents (the panel's account identity); `null`/`undefined`
   * is unknown — the hand-off guard fails closed rather than admit under no actor. */
  actor: () => string | null | undefined
  /** The connection's current active room/voice endpoint id; `null` while it serves no room. */
  activeRoom: () => string | null
  /** The connection's current phase; a leaving session never admits a hand-off — the very phase the
   * root gates the panel's active-room prop on. */
  phase: () => VoiceConnectionState
}

export function createParticipantSurfaceBridge(deps: ParticipantSurfaceBridgeDeps) {
  const drawer = createSurfaceDrawerSession(deps)
  // A delivered entry claims the drawer session for the surface — the closing surface's hand-off
  // record owns the later restore. A refusal abandons the batch and ends only the session the bridge
  // opened, never focusing anything: the drawer focus owner settles focus. The world re-admission
  // refuses an actor switch, an unknown actor, a room move or a leaving session even when the very
  // same rows survive it; the stamp re-admission refuses a departed row or a replaced session instead
  // of opening the new session's surface.
  function open(current: number, accountID: string, stamp: SessionStamp, admission: Admission, deliver: (panel: ParticipantSurfacePanel, live: VoiceVolumeParticipant) => void): void {
    if (!drawer.isCurrent(current) || !deps.surfaceMounted() || !deps.membersOpen.value) return drawer.abandon(current)
    const actor = deps.actor() ?? null
    const room = deps.activeRoom()
    if (actor === null || actor !== admission.actor || room === null || room !== admission.room || deps.phase() === 'LEAVING') return drawer.abandon(current)
    const live = deps.roster().find((candidate) => candidate.accountId === accountID)
    if (!live || live.id !== stamp.id || !sameToken(live.token, stamp.token)) return drawer.abandon(current)
    const panel = deps.panel()
    if (!panel) return drawer.abandon(current)
    drawer.delivered()
    deliver(panel, live)
  }
  function treeMenu(accountID: string, anchor: ParticipantMenuAnchor): void {
    const captured = deps.roster().find((candidate) => candidate.accountId === accountID)
    if (!captured) return
    if (!deps.surfaceMounted() && !deps.requestSurface()) return
    const stamp = stampOf(captured)
    const admission = admissionOf(deps.actor(), deps.activeRoom())
    const current = drawer.begin(anchor.initiator)
    void drawer.reveal().then(() => open(current, accountID, stamp, admission, (panel, live) => panel.openParticipantMenuFromAnchor(live, anchor)))
  }
  function treeProfile(accountID: string, initiator: HTMLElement, previewChannel?: string): void {
    if (previewChannel !== undefined) {
      const actor = deps.actor()
      const valid = () => actor && actor === deps.actor() && actor !== accountID && accountID &&
        deps.hasRosterMember?.(previewChannel, accountID)
      if (!valid() || (!deps.surfaceMounted() && !deps.requestSurface())) return
      const current = drawer.begin(initiator)
      void drawer.reveal().then(() => {
        const panel = deps.panel()
        if (!drawer.isCurrent(current) || !deps.surfaceMounted() || !deps.membersOpen.value ||
            !valid() || !panel?.openGuildProfile) return drawer.abandon(current)
        drawer.delivered()
        panel.openGuildProfile(accountID, initiator)
      })
      return
    }
    const captured = deps.roster().find((candidate) => candidate.accountId === accountID)
    if (!captured) return
    if (!deps.surfaceMounted() && !deps.requestSurface()) return
    const stamp = stampOf(captured)
    const admission = admissionOf(deps.actor(), deps.activeRoom())
    const current = drawer.begin(initiator)
    void drawer.reveal().then(() => open(current, accountID, stamp, admission, (panel) => panel.openVoiceProfileFromCard(accountID, initiator)))
  }
  function cardMenu(participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor): void {
    if (!deps.surfaceMounted() && !deps.requestSurface()) return
    const stamp = stampOf(participant)
    const admission = admissionOf(deps.actor(), deps.activeRoom())
    const current = drawer.begin(anchor.initiator)
    void drawer.reveal().then(() => open(current, participant.accountId ?? '', stamp, admission, (panel, live) => panel.openParticipantMenuFromAnchor(live, anchor)))
  }
  function cardProfile(accountID: string, initiator: HTMLElement | null): void {
    const captured = deps.roster().find((candidate) => candidate.accountId === accountID)
    if (!captured) return
    if (!deps.surfaceMounted() && !deps.requestSurface()) return
    const stamp = stampOf(captured)
    const admission = admissionOf(deps.actor(), deps.activeRoom())
    const current = drawer.begin(initiator)
    void drawer.reveal().then(() => open(current, accountID, stamp, admission, (panel) => panel.openVoiceProfileFromCard(accountID, initiator)))
  }
  return { treeParticipantMenu: treeMenu, treeParticipantProfile: treeProfile, cardParticipantMenu: cardMenu, cardParticipantProfile: cardProfile }
}