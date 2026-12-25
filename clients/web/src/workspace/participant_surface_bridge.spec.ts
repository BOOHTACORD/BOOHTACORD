import { describe, expect, it } from 'vitest'
import type { ParticipantVolumeTarget } from '../voice/participant_volume/types'
import { ANCHOR, ORIGIN, flushTicks, harness } from './participant_surface_bridge_support'
// Focused regressions for the bridge's hand-off and rollback contract (issue #963 U09 B): entries
// hand the captured row to the panel after the drawer settles, re-admit the stamp at hand-off, and
// roll back only what the bridge owns. The shared row/anchor/origin/tick/harness scaffolding lives
// in the pure support module (split for the 120-line bound); the mount-boundary and temporary-
// presentation cases live in participant_surface_bridge_presentation.spec.ts. Every case and
// assertion is unchanged.
describe('participant surface bridge', () => {
  it('hands the very captured row to the panel after the drawer switch settles', async () => {
    const h = harness()
    const captured = h.roster.value[0]
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    expect(h.membersOpen.value).toBe(true)
    expect(h.rememberDrawerHandoff).toHaveBeenCalledTimes(1)
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).toHaveBeenCalledWith(captured, ANCHOR)
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
  })
  it('refuses a target that left during the reveal and rolls back the drawer session it opened', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.roster.value.splice(0, 1)
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('restores the prior nav session when rolling back a nav-originated entry', async () => {
    const h = harness()
    h.navOpen.value = true
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.roster.value.splice(0, 1)
    await flushTicks()
    expect(h.membersOpen.value).toBe(false)
    expect(h.navOpen.value).toBe(true)
  })
  it('refuses a session replaced during the reveal instead of opening the new session', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    const live = h.roster.value[0]
    const token: ParticipantVolumeTarget = { id: 'session-2', accountId: 'qa-member', scope: 1, source: 1 }
    live.id = 'session-2'; live.token = token
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('lets the newest entry deliver and never rolls back from a superseded entry', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.bridge.treeParticipantProfile('qa-member', ORIGIN)
    await flushTicks()
    expect(h.panel.openVoiceProfileFromCard).toHaveBeenCalledTimes(1)
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(true)
  })
  it('rolls back the first entry’s drawer when the batch ends refused', async () => {
    const h = harness()
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.bridge.treeParticipantProfile('qa-member', ORIGIN)
    h.roster.value.splice(0, 1)
    await flushTicks()
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
  it('never closes a drawer the entry did not open', async () => {
    const h = harness()
    h.membersOpen.value = true
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.roster.value.splice(0, 1)
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(true)
  })
  it('carries the card entries through the same admit-and-rollback contract', async () => {
    const h = harness()
    const captured = h.roster.value[0]
    h.bridge.cardParticipantMenu(captured, ANCHOR)
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).toHaveBeenCalledWith(captured, ANCHOR)
    h.roster.value.splice(0, 1)
    h.bridge.cardParticipantProfile('qa-member', ORIGIN)
    await flushTicks()
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(true)
  })
})