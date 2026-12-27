// The participant surface's admission boundary (issue #963 U09 B): the root's participant wiring in
// one bounded leaf. The persistent-mount predicate gates the members panel and feeds the temporary
// overlay; the overlay presents the very same panel once while a direct message or an open panel
// owns the view; the admission bridge decides every tree/card entry hand-off. The leaf owns this
// wiring and never a parallel state: every value reads the root's real owners — the drawer chain,
// the connection, the profile — at hand-off, exactly as the root's own wiring did. The surface's
// rendered bindings stay with the root: the design-fidelity source contract pins the persistent
// mount's literal bindings and the presence resolver there, so both binding presentations remain
// adjacent in the root and consistent for the temporary and the normal mount.
import { computed, type Ref } from 'vue'
import type { OwnProfile } from '../identity/profile_client'
import type { VoiceConnectionState } from '../voice/connection_state/types'
import type { VoiceVolumeParticipant } from '../voice/participant_volume/types'
import { createParticipantSurfaceBridge, isParticipantSurfaceMounted, type ParticipantSurfacePanel } from './participant_surface_bridge'
import { createSurfaceOverlay } from './participant_surface_overlay'

/** The root's owners and edges the surface's admission reads: the drawer chain, the view state the
 * mount predicate reads, the connection's live room and phase, the presented actor and the two
 * panel instance refs the root's template binds to the very same panel element. */
export interface ParticipantSurfaceBoundaryDeps {
  hasRosterMember?: (channel: string, accountId: string) => boolean
  membersOpen: Ref<boolean>
  navOpen: Ref<boolean>
  toggleMembers: () => void
  rememberDrawerHandoff: (origin: HTMLElement | null) => void
  selectedDirectMessage: Readonly<Ref<{ id: string } | null>>
  activePanel: Readonly<Ref<string>>
  voiceConnection: {
    state: VoiceConnectionState
    active: { channelId: string } | null
    voiceVolumeParticipants: VoiceVolumeParticipant[]
  }
  profile: Readonly<Ref<OwnProfile | null>>
  membersPanel: Readonly<Ref<ParticipantSurfacePanel | null>>
  overlayPanel: Readonly<Ref<ParticipantSurfacePanel | null>>
}

export function createParticipantSurfaceBoundary(deps: ParticipantSurfaceBoundaryDeps) {
  // The persistent-mount predicate: the members panel — the menu, the profile popover and the kick
  // feedback's only visible surface — mounts only outside a direct message with no panel open. The
  // root's v-if keeps the literal predicate (design contract); the bridge's refusal and the
  // temporary presentation both read this very predicate.
  const participantSurfaceMounted = computed(() => isParticipantSurfaceMounted(deps.selectedDirectMessage.value, deps.activePanel.value))
  // The single temporary presentation: while the persistent surface is unmounted the boundary
  // presents the very same panel once — temporarily, reachable and single — for the tree's entries;
  // it never coexists with the persistent mount and ends with its drawer session.
  const { active: surfaceOverlayActive, request: requestSurfaceOverlay } = createSurfaceOverlay(participantSurfaceMounted, deps.membersOpen)
  // The single view-to-action bridge: it reveals the members drawer only after the drawer switch
  // settles, re-admits the entry's captured world (actor, active room, phase) and session stamp at
  // hand-off, and rolls back only the drawer session it still owns when a hand-off is refused.
  const surfaceBridge = createParticipantSurfaceBridge({
    membersOpen: deps.membersOpen, navOpen: deps.navOpen, toggleMembers: deps.toggleMembers, rememberDrawerHandoff: deps.rememberDrawerHandoff,
    panel: () => deps.membersPanel.value ?? deps.overlayPanel.value,
    roster: () => deps.voiceConnection.voiceVolumeParticipants,
    surfaceMounted: () => participantSurfaceMounted.value || surfaceOverlayActive.value,
    requestSurface: requestSurfaceOverlay,
    hasRosterMember: deps.hasRosterMember,
    actor: () => deps.profile.value?.account_id ?? null,
    activeRoom: () => deps.voiceConnection.active?.channelId ?? null,
    phase: () => deps.voiceConnection.state,
  })
  return { surfaceBridge, surfaceOverlayActive }
}