import { describe, expect, it } from 'vitest'
import { isParticipantSurfaceMounted } from './participant_surface_bridge'
import { ANCHOR, ORIGIN, flushTicks, harness } from './participant_surface_bridge_support'
// The bridge's mount-boundary and temporary-presentation contract (issue #963 U09 B packet 6 views):
// the surface mounts only outside a direct message with no panel open; while the view unmounts the
// persistent surface, the root presents the very same panel once as a temporary reachable overlay —
// an entry still refuses before any side effect with no presentation available, and still re-admits
// the world and the stamp at hand-off, rolling the drawer back on a refusal as always. Split from
// participant_surface_bridge.spec.ts for the 120-line bound; every case and assertion is unchanged.
describe('participant surface bridge — mount boundary and temporary presentation', () => {
  it('mounts the surface only outside a direct message with no panel open', () => {
    expect(isParticipantSurfaceMounted(null, 'none')).toBe(true)
    expect(isParticipantSurfaceMounted({ id: 'qa-dm' }, 'none')).toBe(false)
    expect(isParticipantSurfaceMounted(null, 'admin')).toBe(false)
  })
  it('refuses before any side effect while the surface is unmounted and cannot be presented', async () => {
    const h = harness({ surfaceMounted: () => false, requestSurface: () => false })
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.bridge.treeParticipantProfile('qa-member', ORIGIN)
    await flushTicks()
    expect(h.membersOpen.value).toBe(false)
    expect(h.rememberDrawerHandoff).not.toHaveBeenCalled()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.panel.openVoiceProfileFromCard).not.toHaveBeenCalled()
  })
  it('requests the root temporary presentation while unmounted and hands the row over after the settle', async () => {
    let presented = false
    const h = harness({ surfaceMounted: () => presented, requestSurface: () => { presented = true; return true } })
    const captured = h.roster.value[0]
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    expect(h.rememberDrawerHandoff).toHaveBeenCalledTimes(1)
    await flushTicks()
    expect(presented).toBe(true)
    expect(h.membersOpen.value).toBe(true)
    expect(h.panel.openParticipantMenuFromAnchor).toHaveBeenCalledWith(captured, ANCHOR)
  })
  it('refuses a world drift on the temporarily presented surface and rolls the drawer back', async () => {
    let presented = false
    const h = harness({ surfaceMounted: () => presented, requestSurface: () => { presented = true; return true } })
    h.bridge.treeParticipantMenu('qa-member', ANCHOR)
    h.roster.value.splice(0, 1)
    await flushTicks()
    expect(h.panel.openParticipantMenuFromAnchor).not.toHaveBeenCalled()
    expect(h.membersOpen.value).toBe(false)
  })
})