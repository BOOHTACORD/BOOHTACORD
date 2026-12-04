import { nextTick, watch, type ComputedRef, type Ref } from 'vue'
import type { SearchTarget } from '../../search/search_target_store'

interface TextTargetOptions {
  channelId: () => string
  contextTarget: ComputedRef<SearchTarget | null>
  historyList: Ref<{ showMessage: (id: string) => Promise<boolean>; beginTargetNavigation: () => void; endTargetNavigation: () => void } | null>
  store: { channelId: string | null; historyLoaded: boolean; openAround: (id: string) => Promise<boolean>; loadNewer: () => Promise<unknown> }
  filesOpen: Ref<boolean>
  replyContextTarget: Ref<string | null>
  searchNavigationError: Ref<string>
  searchTarget: { target: SearchTarget | null; clear: () => void }
}

export function useTextTargetNavigation(options: TextTargetOptions): void {
  const { contextTarget, historyList, store, filesOpen, replyContextTarget, searchNavigationError, searchTarget } = options
  let handledTargetKey = ''
  watch([contextTarget, () => store.channelId, () => store.historyLoaded], async ([target, loadedId, loaded]) => {
    if (!target || loadedId !== options.channelId() || !loaded) return
    const key = `${target.conversationId}:${target.messageId}`
    if (handledTargetKey === key) return
    handledTargetKey = key
    filesOpen.value = false; replyContextTarget.value = null; searchNavigationError.value = ''
    historyList.value?.beginTargetNavigation()
    try {
      if (!await store.openAround(target.messageId) || contextTarget.value?.messageId !== target.messageId) {
        if (contextTarget.value?.messageId === target.messageId) {
          searchNavigationError.value = 'Не удалось открыть найденное сообщение. Попробуйте ещё раз.'
          searchTarget.clear()
        }
        return
      }
      await store.loadNewer()
      await nextTick()
      const shown = await historyList.value?.showMessage(target.messageId)
      if (contextTarget.value?.messageId !== target.messageId) return
      if (shown) searchTarget.clear()
      else { searchNavigationError.value = 'Не удалось найти сообщение в истории канала.'; searchTarget.clear() }
    } finally {
      await nextTick(); await nextTick()
      historyList.value?.endTargetNavigation()
    }
  }, { flush: 'post' })
  watch(() => searchTarget.target, (target) => { if (!target) handledTargetKey = '' })
}
