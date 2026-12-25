import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createParticipantSurfaceBoundary } from './participant_surface_boundary'
import type { ParticipantSurfacePanel } from './participant_surface_bridge'
import type { VoiceConnectionState } from '../voice/connection_state/types'
import { ANCHOR, flushTicks, row } from './participant_surface_bridge_support'
// The admission boundary's composition contract (issue #963 U09 B): the root's participant wiring in
// one leaf — the persistent-mount predicate feeds the temporary overlay, and the real bridge hands
// every tree entry over the root's real owners. The bridge's hand-off decisions stay covered by
// participant_surface_bridge*.spec.ts; the surface's rendered bindings stay with the root, pinned
// by the design-fidelity source contract and the mounted-surface browser fixture.
describe('participant surface admission boundary', () => {
  function harness() {
    const membersOpen = ref(false)
    const navOpen = ref(false)
    const activePanel = ref('admin')
    const selectedDirectMessage = ref<{ id: string } | null>(null)
    const profile = ref({ account_id: 'qa-self', login: 'qa-self', display_name: 'QA Self', role: 'ADMINISTRATOR' as const })
    const voiceConnection = {
      state: 'CONNECTED' as VoiceConnectionState,
      active: { channelId: 'qa-voice' },
      voiceVolumeParticipants: [row('qa-member')],
    }
    const membersPanel = ref<ParticipantSurfacePanel | null>(null)
    const overlayPanel = ref<ParticipantSurfacePanel | null>(null)
    const rememberDrawerHandoff = vi.fn()
    const leaf = createParticipantSurfaceBoundary({
      membersOpen, navOpen, toggleMembers: () => { navOpen.value = false; membersOpen.value = !membersOpen.value },
      rememberDrawerHandoff, selectedDirectMessage, activePanel, voiceConnection, profile, membersPanel, overlayPanel,
    })
    return { membersOpen, navOpen, activePanel, voiceConnection, rememberDrawerHandoff, membersPanel, overlayPanel, ...leaf }
  }
  it('presents the temporary panel and hands a tree entry over through the real wiring', async () => {
    const h = harness()
    const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
    h.overlayPanel.value = panel
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    expect(h.rememberDrawerHandoff).toHaveBeenCalledTimes(1)
    await flushTicks()
    expect(h.surfaceOverlayActive.value).toBe(true)
    expect(h.membersOpen.value).toBe(true)
    expect(panel.openParticipantMenuFromAnchor).toHaveBeenCalledWith(h.voiceConnection.voiceVolumeParticipants[0], ANCHOR)
    expect(h.membersPanel.value).toBeNull()
  })
  it('hands a tree entry to the persistent panel while the surface is mounted', async () => {
    const h = harness()
    h.activePanel.value = 'none'
    const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
    h.membersPanel.value = panel
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    await flushTicks()
    expect(panel.openParticipantMenuFromAnchor).toHaveBeenCalledWith(h.voiceConnection.voiceVolumeParticipants[0], ANCHOR)
    expect(h.surfaceOverlayActive.value).toBe(false)
    expect(h.membersOpen.value).toBe(true)
  })
  it('ends the temporary presentation when the persistent mount takes over', async () => {
    const h = harness()
    const panel: ParticipantSurfacePanel = { openParticipantMenuFromAnchor: vi.fn(), openVoiceProfileFromCard: vi.fn() }
    h.overlayPanel.value = panel
    h.surfaceBridge.treeParticipantMenu('qa-member', ANCHOR)
    await flushTicks()
    expect(h.surfaceOverlayActive.value).toBe(true)
    h.activePanel.value = 'none'
    await nextTick()
    expect(h.surfaceOverlayActive.value).toBe(false)
    expect(h.membersOpen.value).toBe(true)
  })
})