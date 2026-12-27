import { onBeforeUnmount, onMounted, nextTick, ref, watch, type Ref } from 'vue'
import { useWorkspaceDrawerFocus } from './workspace_drawer_focus'
import { clearWorkspaceDrawerHistory, restoreWorkspaceDrawerState, syncWorkspaceDrawerHistory, workspaceHistoryViewFromState, type WorkspaceHistoryView } from './workspace_drawer_history'

export function useWorkspaceDrawers(
  activePanel: Ref<string>,
  guardBack?: (apply: () => void, cancelled: () => void) => void,
) {
  const navOpen = ref(false)
  const membersOpen = ref(false)
  function closeDrawers(): void { navOpen.value = false; membersOpen.value = false }
  function closeDrawersForNavigation(): void {
    if (typeof window !== 'undefined') clearWorkspaceDrawerHistory(window.history)
    closeDrawers()
  }
  function toggleNavigation(): void { membersOpen.value = false; navOpen.value = !navOpen.value }
  function toggleMembers(): void { navOpen.value = false; membersOpen.value = !membersOpen.value }
  function activeDrawer(): WorkspaceHistoryView | null {
    if (navOpen.value) return 'nav'
    if (membersOpen.value) return 'members'
    return activePanel.value === 'search' || activePanel.value === 'admin' || activePanel.value === 'audio' || activePanel.value === 'profile'
      ? activePanel.value
      : null
  }
  function syncHistory(): void {
    if (typeof window !== 'undefined') syncWorkspaceDrawerHistory(window.history, activeDrawer())
  }
  function onPopState(event: PopStateEvent): void {
    const restore = () => restoreWorkspaceDrawerState({ navOpen, membersOpen, activePanel }, event.state)
    const view = workspaceHistoryViewFromState(event.state)
    if (guardBack && activePanel.value === 'profile' && view !== 'profile' && view !== 'nav' && view !== 'members') {
      guardBack(restore, syncHistory)
    } else restore()
  }
  watch([navOpen, membersOpen, activePanel], syncHistory, { flush: 'post' })
  onMounted(() => {
    window.addEventListener('popstate', onPopState)
    restoreWorkspaceDrawerState({ navOpen, membersOpen, activePanel }, window.history.state)
  })
  onBeforeUnmount(() => window.removeEventListener('popstate', onPopState))
  const { modalDrawer } = useWorkspaceDrawerFocus(navOpen, membersOpen, activePanel, closeDrawers)
  // Surface-entry hand-off (issue #963 packet 6 review): a participant surface opened from the nav
  // drawer or a participant card switches the drawer session, leaving its originating trigger inert
  // or hidden. When the surface closes, the owner restores the prior drawer state and returns focus
  // to the very trigger the entry used — a usable origin, never the inert/hidden one.
  let handoff: { origin: HTMLElement; navOpen: boolean; switched: boolean } | null = null
  let handoffEpoch = 0
  watch(membersOpen, (open) => { if (!open) handoff = null })
  function rememberDrawerHandoff(origin: HTMLElement | null): void { handoffEpoch++; handoff = origin ? { origin, navOpen: navOpen.value, switched: !membersOpen.value } : null }
  function restoreDrawerHandoff(opener: HTMLElement | null): void {
    const held = handoff
    const epoch = handoffEpoch
    handoff = null
    if (!held || !held.switched || held.origin !== opener || !held.origin.isConnected || !membersOpen.value) return
    membersOpen.value = false
    navOpen.value = held.navOpen
    void returnFocusAfterDrawerSync(held.origin, epoch)
  }
  // Packet 6 review-gate: the drawer focus owner releases the modal session within a bounded
  // post-flush tick window, so the return waits only for that settle. An unbounded watch on
  // modalDrawer instead lingers for the whole app lifetime whenever the session is non-modal
  // (modalDrawer stays null at >=1280 without the wide voice stage) and then steals focus on an
  // unrelated later drawer change; the bounded settle guards the current state before any transfer.
  async function returnFocusAfterDrawerSync(origin: HTMLElement, epoch: number): Promise<void> {
    for (let tick = 0; tick < 6 && modalDrawer.value === 'members'; tick += 1) await nextTick()
    if (modalDrawer.value === 'members' || epoch !== handoffEpoch) return
    if (!origin.isConnected || origin.closest('[inert]') || origin.getClientRects().length === 0) return
    origin.focus({ preventScroll: true })
  }
  return { navOpen, membersOpen, modalDrawer, closeDrawers, closeDrawersForNavigation, toggleNavigation, toggleMembers, rememberDrawerHandoff, restoreDrawerHandoff }
}
