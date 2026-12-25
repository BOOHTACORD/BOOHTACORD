import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createSurfaceDrawerSession } from './participant_surface_drawer'
// Focused regressions for the drawer-session leaf (issue #963 U09 B split): claims supersede, a
// batch inherits the first opener's nav session, a refusal rolls back only the session the leaf
// still owns, a delivery releases the hold and the settle seam only delays the reveal. The bridge's
// own specs keep the end-to-end refusal contract on the real bridge; these pin the leaf's edges.
const flushTicks = async (): Promise<void> => { for (let tick = 0; tick < 4; tick += 1) await nextTick() }
function harness(settle?: () => Promise<void>) {
  const membersOpen = ref(false)
  const navOpen = ref(false)
  const rememberDrawerHandoff = vi.fn()
  const drawer = createSurfaceDrawerSession({
    membersOpen, navOpen, toggleMembers: () => { navOpen.value = false; membersOpen.value = !membersOpen.value }, rememberDrawerHandoff, settle,
  })
  return { membersOpen, navOpen, rememberDrawerHandoff, drawer }
}
describe('participant surface drawer session', () => {
  it('claims each entry, remembers the hand-off origin and tracks the newest claim', () => {
    const h = harness()
    const first = h.drawer.begin(null)
    const second = h.drawer.begin(null)
    expect(h.rememberDrawerHandoff).toHaveBeenCalledTimes(2)
    expect(first).not.toBe(second)
    expect(h.drawer.isCurrent(first)).toBe(false)
    expect(h.drawer.isCurrent(second)).toBe(true)
  })
  it('reveals a closed drawer through the toggle and leaves an open one alone', async () => {
    const h = harness()
    h.drawer.begin(null)
    void h.drawer.reveal()
    await flushTicks()
    expect(h.membersOpen.value).toBe(true)
    void h.drawer.reveal()
    await flushTicks()
    expect(h.membersOpen.value).toBe(true)
  })
  it('rolls a refused batch back to the nav session the first opener carried', async () => {
    const h = harness()
    h.navOpen.value = true
    h.drawer.begin(null)
    const second = h.drawer.begin(null)
    void h.drawer.reveal()
    await flushTicks()
    expect(h.membersOpen.value).toBe(true)
    h.drawer.abandon(second)
    expect(h.membersOpen.value).toBe(false)
    expect(h.navOpen.value).toBe(true)
  })
  it('never rolls back from a superseded claim', () => {
    const h = harness()
    const first = h.drawer.begin(null)
    h.drawer.begin(null)
    h.membersOpen.value = true
    h.drawer.abandon(first)
    expect(h.membersOpen.value).toBe(true)
    expect(h.navOpen.value).toBe(false)
  })
  it('releases the hold on delivery so no later refusal rolls the delivered session back', async () => {
    const h = harness()
    h.navOpen.value = true
    const current = h.drawer.begin(null)
    void h.drawer.reveal()
    await flushTicks()
    h.drawer.delivered()
    h.drawer.abandon(current)
    expect(h.membersOpen.value).toBe(true)
    expect(h.navOpen.value).toBe(false)
  })
  it('never closes a drawer the entry did not open', () => {
    const h = harness()
    h.membersOpen.value = true
    const current = h.drawer.begin(null)
    h.drawer.abandon(current)
    expect(h.membersOpen.value).toBe(true)
  })
  it('abandons nothing when the drawer cycle closed before the refusal lands', () => {
    const h = harness()
    const current = h.drawer.begin(null)
    h.membersOpen.value = true
    h.membersOpen.value = false
    h.drawer.abandon(current)
    expect(h.membersOpen.value).toBe(false)
    expect(h.navOpen.value).toBe(false)
  })
  it('holds the reveal on the settle seam until the fixture releases it', async () => {
    let release: (() => void) | undefined
    const h = harness(() => new Promise<void>((resolve) => { release = resolve }))
    h.drawer.begin(null)
    let revealed = false
    void h.drawer.reveal().then(() => { revealed = true })
    await flushTicks()
    expect(h.membersOpen.value).toBe(true)
    expect(revealed).toBe(false)
    release?.()
    await flushTicks()
    expect(revealed).toBe(true)
  })
})