import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { createSurfaceOverlay } from './participant_surface_overlay'

// The composition boundary's temporary presentation (issue #963 U09 B packet 6 views): the overlay
// activates only for an unmounted view, never coexists with the persistent surface and never
// outlives its drawer session. The bridge owns every hand-off decision; this leaf owns the state.
describe('participant surface overlay', () => {
  it('activates for an unmounted view and ends when the persistent surface takes over', async () => {
    const mounted = ref(false)
    const membersOpen = ref(false)
    const overlay = createSurfaceOverlay(mounted, membersOpen)
    expect(overlay.request()).toBe(true)
    expect(overlay.active.value).toBe(true)
    mounted.value = true
    await nextTick()
    expect(overlay.active.value).toBe(false)
  })
  it('never outlives the drawer session that presented it', async () => {
    const mounted = ref(false)
    const membersOpen = ref(false)
    const overlay = createSurfaceOverlay(mounted, membersOpen)
    overlay.request()
    membersOpen.value = true
    await nextTick()
    expect(overlay.active.value).toBe(true)
    membersOpen.value = false
    await nextTick()
    expect(overlay.active.value).toBe(false)
  })
  it('a request while the persistent surface is mounted never activates the overlay', async () => {
    const mounted = ref(true)
    const membersOpen = ref(false)
    const overlay = createSurfaceOverlay(mounted, membersOpen)
    expect(overlay.request()).toBe(true)
    await nextTick()
    expect(overlay.active.value).toBe(false)
  })
})