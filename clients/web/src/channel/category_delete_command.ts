import { nextTick, ref, watch, type Ref } from 'vue'

import { deleteEmptyCategory, type AdminTopologyRequest } from './admin_topology_client'
import { requestFailureMessage } from '../request_feedback'
import { confirmedTargetIsCurrent } from './member_topology/confirmed_target'
import type { TopologyCategory } from './topology_client'

export interface CategoryDeleteSnapshot { accountId?: string; categories: TopologyCategory[]; revision: number; selectedCategoryId: string }
export interface CategoryConfirmation { ask: (message: string) => Promise<boolean>; cancel: () => boolean }
export interface CategoryDeleteCommandDeps {
  snapshot: () => CategoryDeleteSnapshot
  selected: () => TopologyCategory | undefined
  busy: () => boolean
  mutating: Ref<boolean>
  localError: Ref<string | null>
  localStatus: Ref<string | null>
  resetFeedback: () => void
  changed: () => void
  confirmation: () => CategoryConfirmation | null
  request?: AdminTopologyRequest
}

// The owner-local delete lifecycle extracted from AdminCategoryControls so the command wrappers stay
// readable inside the hard line budget (the member/category command-state precedent). confirming is the
// synchronous confirmation admission: one ask per admitted opener activation lands before the nextTick,
// duplicates are ignored, every sibling command is rejected while it is held, and no control renders busy
// before the explicit Confirm. The target watcher and the post-answer re-guard both invalidate a stale
// confirmation — switched selected category, account, category list, revision or eligibility — so zero
// DELETEs escape it, while the structure-change message, the parent readback, the exact confirmed DELETE
// and the failure mapping stay as before. A same-task invalidation can race the ask: AdminConfirmation
// opens its dialog only in ask()'s post-nextTick continuation, so the watcher's cancel() reports false
// and the stale dialog would open afterwards. The invalidation latch therefore defers a bounded cancel
// until the stale ask opens, and the admission token keeps a superseded admission's deferred callback
// away from a later ask.
export function createCategoryDeleteCommand(deps: CategoryDeleteCommandDeps) {
  const confirming = ref(false)
  let admission = 0

  async function remove(): Promise<void> {
    const current = deps.snapshot()
    const category = deps.selected()
    if (deps.busy() || confirming.value || !category || category.channels.length) return
    const confirmedAccountId = current.accountId
    const confirmedCategories = current.categories
    const confirmedRevision = current.revision
    const confirmedCategory = { ...category, channels: [...category.channels] }
    confirming.value = true
    const token = ++admission
    let cancelQueued = false
    const stopWatchingTarget = watch(() => {
      const live = deps.snapshot()
      return [live.categories, live.revision, live.selectedCategoryId]
    }, () => {
      const live = deps.snapshot()
      if (live.accountId !== confirmedAccountId || live.categories !== confirmedCategories ||
          live.selectedCategoryId !== confirmedCategory.id ||
          !confirmedTargetIsCurrent({ revision: live.revision, categories: live.categories }, confirmedCategory, confirmedRevision)) {
        if (!cancelQueued && !deps.confirmation()?.cancel()) { cancelQueued = true; void closeStaleAsk() }
      }
    }, { deep: true })
    async function closeStaleAsk(): Promise<void> {
      for (let attempt = 0; attempt < 3; attempt++) {
        await nextTick()
        if (token === admission && deps.confirmation()?.cancel()) return
      }
    }
    let confirmed = false
    try { confirmed = !!(await deps.confirmation()?.ask(`Удалить пустой раздел «${confirmedCategory.name}»? Каналов в нём нет; раздел исчезнет из списка.`)) }
    finally { stopWatchingTarget(); confirming.value = false }
    const live = deps.snapshot()
    if (live.accountId !== confirmedAccountId) return
    if (live.categories !== confirmedCategories || !confirmedTargetIsCurrent({ revision: live.revision, categories: live.categories }, confirmedCategory, confirmedRevision)) {
      deps.resetFeedback()
      deps.localError.value = 'Структура изменилась. Раздел не удалён; обновите список и подтвердите действие ещё раз.'
      deps.changed()
      return
    }
    if (!confirmed || live.selectedCategoryId !== confirmedCategory.id) return
    deps.resetFeedback()
    deps.mutating.value = true
    try {
      await deleteEmptyCategory(confirmedCategory.id, confirmedRevision, deps.request)
      deps.localStatus.value = 'Пустой раздел удалён. Обновляем список.'
      deps.changed()
    } catch (cause) {
      deps.localError.value = requestFailureMessage(cause, 'Не удалось удалить раздел.')
      deps.changed()
    } finally { deps.mutating.value = false }
  }

  return { confirming, remove }
}