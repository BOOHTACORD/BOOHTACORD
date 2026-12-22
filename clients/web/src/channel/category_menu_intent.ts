import { watch, type Ref } from 'vue'
import type { ChannelTopology, TopologyCategory } from './topology_client'

// One open menu invocation: the measured anchor, the captured topology revision,
// the target category and the actor that opened it.
export interface MenuIntent { x: number; y: number; revision: number; category: TopologyCategory; actor: string }

// An intent is dispatchable only while it is still the open menu, still opened by
// the current actor on the current revision, and its target still exists.
export function menuIntentIsCurrent(intent: MenuIntent, menu: MenuIntent | null, accountId: string, topology: ChannelTopology): boolean {
  return menu === intent && intent.actor === accountId && intent.revision === topology.revision
    && topology.categories.some(({ id }) => id === intent.category.id)
}

// Owners mutate the actor, revision and category lists in place, so identity-based
// watching misses every in-place update; scalar getters dismiss the stale intent.
export function watchCategoryMenuIntent(accountId: () => string, topology: () => ChannelTopology, menu: Ref<MenuIntent | null>, dismiss: () => void): void {
  watch(() => [accountId(), topology().revision, topology().categories.map(({ id }) => id).join('|')], () => {
    const open = menu.value
    if (open && (open.actor !== accountId() || open.revision !== topology().revision
      || !topology().categories.some(({ id }) => id === open.category.id))) dismiss()
  })
}

// A refreshed topology can replace the target category object while keeping its id, so
// the id-list watcher above stays silent. Repoint the open intent at the live object;
// render and dispatch then read current channels instead of the stale captured snapshot.
export function watchMenuIntentTarget(topology: () => ChannelTopology, menu: Ref<MenuIntent | null>): void {
  watch(() => topology().categories, categories => {
    const open = menu.value
    const live = open && categories.find(({ id }) => id === open.category.id)
    if (open && live && live !== open.category) open.category = live
  }, { flush: 'post' })
}