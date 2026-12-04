import { nextTick, type Ref } from 'vue'
import type { Position } from './dom'

interface TextHistoryView {
  beginTargetNavigation: () => void
  endTargetNavigation: () => void
  restoreMessagePosition: (position: Position) => Promise<boolean>
}

export async function restoreTextHistoryPosition(position: Position, channelId: () => string,
  historyList: Ref<TextHistoryView | null>, store: { openAround: (id: string) => Promise<boolean>; loadNewer: () => Promise<unknown> }): Promise<void> {
  const channel = channelId()
  const list = historyList.value
  list?.beginTargetNavigation()
  try {
    if (!await store.openAround(position.id) || channelId() !== channel) return
    await store.loadNewer()
    await nextTick()
    if (channelId() !== channel) return
    await list?.restoreMessagePosition(position)
  } finally {
    await nextTick()
    list?.endTargetNavigation()
  }
}
