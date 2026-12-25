// Shared scaffolding for the participant-surface bridge's focused regressions (issue #963 U09 B
// split): the roster row factory, the menu anchor and origin stand-ins, the bounded tick flush and
// the bridge harness both focused specs share. Test scaffolding only — no production state, no
// assertions, no fixture glue.
import { vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createParticipantSurfaceBridge, type ParticipantSurfacePanel } from './participant_surface_bridge'
import type { VoiceVolumeParticipant } from '../voice/participant_volume/types'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'

export const row = (accountId: string, session = 'session-1'): VoiceVolumeParticipant => ({
  accountId, deafened: false, id: session, microphoneMuted: false, name: accountId, speaking: false, volume: 100,
  token: { id: session, accountId, scope: 1, source: 1 },
})
export const ANCHOR = { x: 0, y: 0, anchorRect: null, initiator: null } as unknown as ParticipantMenuAnchor
export const ORIGIN = null as unknown as HTMLElement
export const flushTicks = async (): Promise<void> => { for (let tick = 0; tick < 4; tick += 1) await nextTick() }

/** The real bridge over the root's deps in their stable default world (qa-self in qa-voice,
 * CONNECTED, surface mounted, a presentation available); an override moves exactly one dep, the
 * way the root's own bindings change when the world changes. */
export function harness(overrides: Partial<Parameters<typeof createParticipantSurfaceBridge>[0]> = {}) {
  const membersOpen = ref(false)
  const navOpen = ref(false)
  const roster = ref<VoiceVolumeParticipant[]>([row('qa-member')])
  const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
  const rememberDrawerHandoff = vi.fn()
  const bridge = createParticipantSurfaceBridge({
    membersOpen, navOpen, toggleMembers: () => { navOpen.value = false; membersOpen.value = !membersOpen.value },
    rememberDrawerHandoff, panel: () => panel, roster: () => roster.value, surfaceMounted: () => true,
    requestSurface: () => true,
    actor: () => 'qa-self', activeRoom: () => 'qa-voice', phase: () => 'CONNECTED', ...overrides,
  })
  return { membersOpen, navOpen, roster, panel, rememberDrawerHandoff, bridge }
}