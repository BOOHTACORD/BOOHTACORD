// The members-drawer session lifecycle for the participant-surface bridge (issue #963 U09 B): every
// entry claims the drawer transition, only the newest claim may hand off or roll back, and a refused
// hand-off ends only the drawer session this leaf still owns — never a newer entry's delivered
// session and never focus: the drawer focus owner settles focus. The bridge owns the re-admission
// decision; this leaf owns the drawer session around it.
import { nextTick, type Ref } from 'vue'

/** The drawer-session edges the bridge's deps carry: the members/nav drawer state, the toggle, the
 * hand-off record for the closing surface and the optional post-switch settle seam. */
export interface SurfaceDrawerSessionDeps {
  membersOpen: Ref<boolean>
  navOpen: Ref<boolean>
  toggleMembers: () => void
  rememberDrawerHandoff: (origin: HTMLElement | null) => void
  /** Optional extra post-switch await. The production root leaves it unset — the bounded tick window
   * is the drawer-switch settle — while a focused-owner fixture may hold the window to move the
   * world mid-reveal; the bridge owns every decision, the seam only delays the hand-off. */
  settle?: () => Promise<void>
}

export function createSurfaceDrawerSession(deps: SurfaceDrawerSessionDeps) {
  // Drawer-session ownership: every entry claims the transition and only the newest claim may hand
  // off or roll back, so a superseded entry never opens a stale surface nor closes a newer one's
  // drawer. `opened` carries the batch's pre-switch nav state from the first entry that opened a
  // closed members drawer; a later entry in the same settle window inherits that session instead of
  // claiming the already-open drawer, so a batch ending refused still rolls the drawer back.
  let claim = 0
  let opened: { navBefore: boolean } | null = null
  function isCurrent(current: number): boolean { return current === claim }
  async function reveal(): Promise<void> {
    if (deps.membersOpen.value) return
    deps.toggleMembers()
    await nextTick(); await nextTick()
    if (deps.settle) await deps.settle()
  }
  function begin(origin: HTMLElement | null): number {
    const current = ++claim
    deps.rememberDrawerHandoff(origin)
    if (!opened && !deps.membersOpen.value) opened = { navBefore: deps.navOpen.value }
    return current
  }
  function delivered(): void {
    opened = null
  }
  function abandon(current: number): void {
    if (current !== claim) return
    const held = opened
    opened = null
    if (!held || !deps.membersOpen.value) return
    deps.membersOpen.value = false
    deps.navOpen.value = held.navBefore
  }
  return { isCurrent, reveal, begin, delivered, abandon }
}