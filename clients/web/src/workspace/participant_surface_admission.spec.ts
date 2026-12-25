import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createParticipantSurfaceBridge, type ParticipantSurfacePanel } from './participant_surface_bridge'
import type { VoiceVolumeParticipant } from '../voice/participant_volume/types'
import type { ParticipantMenuAnchor } from './participant_menu/menu_surface'
// Admission regressions for the bridge (issue #963 U09 B follow-up): the world the entry was
// admitted under — the actor account, the active room endpoint and the connection phase — is
// re-validated at hand-off separately from the session stamp. The world cases deliberately keep
// the very same roster rows in place, so only the world re-admission can refuse them; the session
// cases prove a refused stale claim never unwinds a newer entry and an aborted drawer cycle is
// never resurrected. The real bridge decides every case; the harness only mirrors the root's deps.
const row = (accountId: string, session = 'session-1'): VoiceVolumeParticipant => ({
  accountId, deafened: false, id: session, microphoneMuted: false, name: accountId, speaking: false, volume: 100,
  token: { id: session, accountId, scope: 1, source: 1 },
})
const ANCHOR = { x: 0, y: 0, anchorRect: null, initiator: null } as unknown as ParticipantMenuAnchor
const ORIGIN = null as unknown as HTMLElement
const flushTicks = async (): Promise<void> => { for (let tick = 0; tick < 4; tick += 1) await nextTick() }
function harness() {
  const membersOpen = ref(false)
  const navOpen = ref(false)
  const roster = ref<VoiceVolumeParticipant[]>([row('qa-member')])
  const actor = ref<string | null>('qa-self')
  const room = ref<string | null>('qa-voice')
  const phase = ref<'CONNECTED' | 'LEAVING'>('CONNECTED')
  const surfaceMounted = ref(true)
  const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
  const bridge = createParticipantSurfaceBridge({
    membersOpen, navOpen, toggleMembers: () => { navOpen.value = false; membersOpen.value = !membersOpen.value },
    rememberDrawerHandoff: vi.fn(), panel: () => panel, roster: () => roster.value, surfaceMounted: () => surfaceMounted.value,
    requestSurface: () => true,
    actor: () => actor.value, activeRoom: () => room.value, phase: () => phase.value,
  })
  return { membersOpen, navOpen, roster, panel, bridge, actor, room, phase, surfaceMounted }
}
describe('participant surface bridge — world admission at hand-off', () => {
  it('refuses an actor change during the reveal and rolls back the drawer session it opened', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.actor.value = 'qa-other'
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('refuses an actor that is unknown at hand-off instead of admitting under no actor', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.actor.value = null
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('refuses an entry captured under no actor even once the actor becomes known', async () => {
    const h = harness()
    h.actor.value = null
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.actor.value = 'qa-self'
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('refuses a room move that keeps the very same rows instead of opening the stale room', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.room.value = 'qa-voice-2'
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('refuses a leaving session that keeps the very same rows on the phase alone', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.phase.value = 'LEAVING'
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('carries the card entries through the same world admission', async () => {
    const h = harness()
    h.bridge.cardParticipantMenu(h.roster.value[0], ANCHOR)
    h.actor.value = 'qa-other'
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('never unwinds a newer entry\'s delivery when an older claim is refused', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.actor.value = 'qa-other'
    h.bridge.treeParticipantProfile('qa-member', ORIGIN)
    await flushTicks()
    expect(h.panel.openVoiceProfileFromCard).toHaveBeenCalledTimes(1)
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(true)
  })
  it('aborts a hand-off whose drawer session was closed before the settle and resurrects nothing', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.membersOpen.value = false
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
    expect(h.navOpen.value).toBe(false)
  })
  it('refuses a hand-off whose surface unmounted during the reveal', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.surfaceMounted.value = false
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
})