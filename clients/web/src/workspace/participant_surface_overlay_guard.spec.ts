import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createParticipantSurfaceBoundary } from './participant_surface_boundary'
import type { ParticipantSurfacePanel } from './participant_surface_bridge'
import type { OwnProfile } from '../identity/profile_client'
import type { VoiceConnectionState } from '../voice/connection_state/types'
import { ANCHOR, ORIGIN, flushTicks, row } from './participant_surface_bridge_support'
// Overlay-admission guard (issue #963 U09 B review): the real boundary composes the real bridge with
// the real overlay leaf over real refs, under the view that unmounts the persistent surface. An
// entry whose captured target the live roster no longer carries — an absent, departed, fallback or
// self row — must refuse before ANY side effect: the temporary presentation is never left active
// when no drawer session owns it. The session-owned refusals keep ending it exactly as before.
function harness() {
  const membersOpen = ref(false)
  const navOpen = ref(false)
  const selectedDirectMessage = ref<{ id: string } | null>({ id: 'qa-dm' })
  const profile = ref<OwnProfile | null>({ account_id: 'qa-self', login: 'qa-self', display_name: 'QA Self', role: 'ADMINISTRATOR' })
  const voiceConnection = { state: 'CONNECTED' as VoiceConnectionState, active: { channelId: 'qa-voice' } as { channelId: string } | null, voiceVolumeParticipants: [row('qa-member')] }
  const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
  const rememberDrawerHandoff = vi.fn()
  const leaf = createParticipantSurfaceBoundary({
    membersOpen, navOpen, toggleMembers: () => { navOpen.value = false; membersOpen.value = !membersOpen.value },
    rememberDrawerHandoff, selectedDirectMessage, activePanel: ref('none'), voiceConnection, profile,
    membersPanel: ref<ParticipantSurfacePanel | null>(null), overlayPanel: ref<ParticipantSurfacePanel | null>(panel),
  })
  return { membersOpen, profile, voiceConnection, rememberDrawerHandoff, panel, ...leaf }
}
const guest = () => ({ ...row('guest'), accountId: null, id: 'qa-session-guest', token: null })
const nothingStranded = (h: ReturnType<typeof harness>): void => {
  expect(h.surfaceOverlayActive.value).toBe(false)
  expect(h.membersOpen.value).toBe(false)
}
describe('participant surface overlay guard — unmounted-view entries refuse absent targets before any side effect', () => {
  it('a menu entry for a row the live roster lost activates nothing', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantMenu('qa-gone', ANCHOR)
    await flushTicks()
    nothingStranded(h)
    expect(h.rememberDrawerHandoff).not.toHaveBeenCalled()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
  })
  it('a profile entry for a row the live roster lost activates nothing', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantProfile('qa-gone', ORIGIN)
    await flushTicks()
    nothingStranded(h)
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
  })
  it('a card profile entry for a row the live roster lost activates nothing', async () => {
    const h = harness()
    h.surfaceBridge.cardParticipantProfile('qa-gone', null)
    await flushTicks()
    nothingStranded(h)
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
  })
  it('the self entry — the actor the volume roster never carries — activates nothing', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantMenu('qa-self', ANCHOR)
    await flushTicks()
    nothingStranded(h)
  })
  it('a fallback session-id entry — a row with no verified account — activates nothing', async () => {
    const h = harness()
    h.voiceConnection.voiceVolumeParticipants.push(guest())
    h.surfaceBridge.treeParticipantProfile('qa-session-guest', ORIGIN)
    await flushTicks()
    nothingStranded(h)
  })
  it('repeated absent entries leave nothing behind and a later real entry still delivers', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantMenu('qa-gone', ANCHOR)
    h.surfaceBridge.treeParticipantProfile('qa-gone', ORIGIN)
    await flushTicks()
    nothingStranded(h)
    expect(h.rememberDrawerHandoff).not.toHaveBeenCalled()
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    await flushTicks()
    expect(h.surfaceOverlayActive.value).toBe(true)
    expect(h.membersOpen.value).toBe(true)
    expect(h.panel.openParticipantMenuFromAnchor).toHaveBeenCalledTimes(1)
  })
  it('an absent entry during a delivered session disturbs neither the session nor the presentation', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    await flushTicks()
    h.surfaceBridge.treeParticipantProfile('qa-gone', ORIGIN)
    await flushTicks()
    expect(h.membersOpen.value).toBe(true)
    expect(h.surfaceOverlayActive.value).toBe(true)
    expect(h.panel.openParticipantMenuFromAnchor).toHaveBeenCalledTimes(1)
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
  })
  it('a card entry for a row the roster lost still rolls back through its drawer session', async () => {
    const h = harness()
    const [live] = h.voiceConnection.voiceVolumeParticipants.splice(0, 1)
    h.surfaceBridge.cardParticipantMenu(live, ANCHOR)
    await flushTicks()
    nothingStranded(h)
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
  })
  it('a target leaving mid-reveal still rolls the drawer back and ends the presentation', async () => {
    const h = harness()
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    h.voiceConnection.voiceVolumeParticipants.splice(0, 1)
    await flushTicks()
    nothingStranded(h)
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
  })
  it('the world refusals — no actor, a leaving phase, no room — still end the presentation they activated', async () => {
    const noActor = harness(); noActor.profile.value = null
    const leaving = harness(); leaving.voiceConnection.state = 'LEAVING'
    const noRoom = harness(); noRoom.voiceConnection.active = null
    for (const h of [noActor, leaving, noRoom]) {
      h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
      await flushTicks()
      nothingStranded(h)
      expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    }
  })
})