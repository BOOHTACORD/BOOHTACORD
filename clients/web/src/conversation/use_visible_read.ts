import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { firstUnreadIsVisible, newestVisibleServerMessageId, shouldAdvanceVisibleRead } from './read_visibility'

interface ReadMessage { id: string; deleted?: boolean; sendStatus?: 'sending' | 'checking' | 'failed' }

export function useVisibleRead(options: {
  conversationId: () => string
  loadedConversationId: () => string | null
  messages: () => readonly ReadMessage[]
  skipDeleted?: boolean
  firstUnreadMessageId?: () => string | undefined
  canRead: () => boolean
  advance: (conversationId: string, messageId: string) => Promise<boolean>
  retryDelay?: (error: unknown) => number
  refreshCounters: () => void
}) {
  const readRoot = ref<HTMLElement | null>(null)
  const pending = new Set<string>()
  let lastReadKey = ''
  let generation = 0
  let deferred: { key: string; until: number } | undefined

  async function markVisibleRead(): Promise<void> {
    if (!options.canRead()) return
    const conversationId = options.conversationId()
    const messages = options.messages()
    const viewport = readRoot.value?.querySelector<HTMLElement>('.message-list') ?? null
    if (!firstUnreadIsVisible(viewport, options.firstUnreadMessageId?.())) return
    const messageId = newestVisibleServerMessageId(viewport, messages, options.skipDeleted)
    if (!messageId) return
    const key = `${conversationId}:${messageId}`
    const requestGeneration = generation
    const pendingKey = `${requestGeneration}:${key}`
    if (deferred?.key === key && Date.now() < deferred.until) return
    if (!shouldAdvanceVisibleRead(messages, lastReadKey, conversationId, messageId) || pending.has(pendingKey)) return
    pending.add(pendingKey)
    try {
      const advanced = await options.advance(conversationId, messageId)
      if (advanced && generation === requestGeneration && options.conversationId() === conversationId) {
        deferred = undefined
        if (shouldAdvanceVisibleRead(options.messages(), lastReadKey, conversationId, messageId)) lastReadKey = key
        options.refreshCounters()
      }
    } catch (error) {
      const delay = options.retryDelay?.(error) ?? 0
      if (delay > 0 && generation === requestGeneration && options.conversationId() === conversationId) {
        deferred = { key, until: Date.now() + delay }
      }
    } finally { pending.delete(pendingKey) }
  }
  function queueVisibleRead(): void { void markVisibleRead() }
  watch(options.conversationId, () => { generation++; pending.clear(); lastReadKey = ''; deferred = undefined }, { flush: 'sync' })
  watch([options.canRead, options.conversationId, options.loadedConversationId, options.messages, options.firstUnreadMessageId ?? (() => undefined)], queueVisibleRead, { flush: 'post' })
  onMounted(() => {
    document.addEventListener('visibilitychange', queueVisibleRead)
    window.addEventListener('resize', queueVisibleRead)
    queueVisibleRead()
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', queueVisibleRead)
    window.removeEventListener('resize', queueVisibleRead)
  })
  return { readRoot, queueVisibleRead }
}
