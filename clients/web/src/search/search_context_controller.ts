import { shallowRef, ref } from 'vue'

interface ContextItem { id: string; deleted: boolean; createdAt?: string; revision?: number }
type ContextStatus = 'idle' | 'loading' | 'ready' | 'deleted' | 'unavailable' | 'error'
interface Page<Item> { messages: Item[]; nextCursor?: string }

export function createSearchContextController<Item extends ContextItem>(load: (messageId: string) => Promise<Page<Item>>,
  paging: { newer?: (id: string) => Promise<Page<Item>>; older?: (id: string) => Promise<Page<Item>> } = {}) {
  const messages = shallowRef<Item[]>([])
  const status = ref<ContextStatus>('idle')
  const hasNewer = ref(false), olderCursor = ref<string | undefined>(), pagingError = ref(''), pagingPending = ref(false)
  let newerCursor = ''
  let sequence = 0
  let anchor = ''
  const deleted = new Set<string>()
  const refreshed = new Map<string, Item>()
  // Only ids are buffered. Never publish an in-flight snapshot if an event
  // had to be discarded while it was being read.
  const unseen = new Map<string, 'edit' | 'delete'>()
  let overflow = false
  function resetHints() {
    deleted.clear()
    refreshed.clear()
    unseen.clear()
    overflow = false
  }
  async function readPage(request: () => Promise<Page<Item>>, publish: (page: Page<Item>) => void) {
    const current = sequence
    overflow = false
    for (let attempt = 0; attempt < 2; attempt++) {
      const page = await request()
      if (current !== sequence) return
      if (overflow) throw new Error('Too many context changes')
      const edited = page.messages.filter(item => !item.deleted && unseen.get(item.id) === 'edit')
      if (!edited.length) return publish(page)
      for (const item of edited) unseen.delete(item.id)
    }
    throw new Error('Context changed during retry')
  }
  function merge(item: Item, previous?: Item): Item {
    const latest = previous && (previous.revision ?? 0) > (item.revision ?? 0) ? previous : item
    if (item.deleted || previous?.deleted || unseen.get(item.id) === 'delete') deleted.add(item.id)
    unseen.delete(item.id)
    return deleted.has(item.id) ? {
      ...latest, deleted: true, body: '', attachments: [], mentionUserIds: [], replyPreview: undefined,
    } : latest
  }
  async function refreshMessage(id: string, removed = false): Promise<void> {
    if (!anchor || deleted.has(id)) return
    if (id !== anchor && !messages.value.some(item => item.id === id)) {
      const reading = status.value === 'loading' || pagingPending.value
      if ((!reading && !removed) || unseen.get(id) === 'delete') return
      if (!unseen.has(id) && unseen.size >= 256) {
        unseen.delete(unseen.keys().next().value!)
        if (reading) overflow = true
      }
      unseen.set(id, removed ? 'delete' : 'edit')
      return
    }
    const current = sequence
    if (removed) {
      deleted.add(id)
      refreshed.delete(id)
      messages.value = messages.value.map(item => item.id === id ? merge(item) : item)
      if (id === anchor && status.value !== 'loading') status.value = 'deleted'
      return
    }
    const page = await load(id)
    if (current !== sequence || deleted.has(id)) return
    const item = page.messages.find(item => item.id === id)
    if (!item) throw new Error('Сообщение больше недоступно.')
    refreshed.set(id, merge(item, refreshed.get(id)))
    messages.value = messages.value.map(previous => previous.id === id ? merge(refreshed.get(id)!, previous) : previous)
    if (id === anchor && messages.value.find(item => item.id === id)?.deleted) status.value = 'deleted'
  }

  async function open(messageId: string): Promise<void> {
    const current = ++sequence
    anchor = messageId; resetHints()
    messages.value = []
    hasNewer.value = false; olderCursor.value = undefined; pagingError.value = ''; pagingPending.value = false
    status.value = 'loading'
    try {
      await readPage(() => load(messageId), page => {
        if (page.messages[0]?.id !== messageId) { status.value = 'unavailable'; return }
        messages.value = page.messages.map(item => merge(item, refreshed.get(item.id)))
        newerCursor = messageId; hasNewer.value = Boolean(paging.newer); olderCursor.value = page.nextCursor
        status.value = messages.value[0].deleted ? 'deleted' : 'ready'
      })
    } catch {
      if (current === sequence) status.value = 'error'
    }
  }

  async function append(direction: 'newer' | 'older'): Promise<void> {
    const fetch = paging[direction], cursor = direction === 'newer' ? newerCursor : olderCursor.value
    if (!fetch || !cursor || pagingPending.value || (direction === 'newer' && !hasNewer.value)) return
    const current = sequence
    pagingPending.value = true; pagingError.value = ''
    try {
      await readPage(() => fetch(cursor), page => {
        const updates = new Map(page.messages.map(item => [item.id, merge(item, messages.value.find(previous => previous.id === item.id))])), seen = new Set<string>()
        const ordered = direction === 'newer' ? [...page.messages].reverse().concat(messages.value) : messages.value.concat(page.messages)
        messages.value = ordered.filter(item => { if (seen.has(item.id)) return false; seen.add(item.id); return true }).map(item => updates.get(item.id) ?? item)
        if (direction === 'newer') { newerCursor = page.nextCursor ?? newerCursor; hasNewer.value = Boolean(page.nextCursor) }
        else olderCursor.value = page.nextCursor
      })
    } catch { if (current === sequence) pagingError.value = 'Не удалось загрузить страницу. Повторите попытку.' }
    finally { if (current === sequence) pagingPending.value = false }
  }
  function clear(): void { sequence++; anchor = ''; resetHints(); messages.value = []; status.value = 'idle'; hasNewer.value = false; olderCursor.value = undefined; pagingPending.value = false }

  return { messages, status, hasNewer, olderCursor, pagingPending, pagingError, open, clear, refreshMessage,
    loadNewer: () => append('newer'), loadOlder: () => append('older') }
}
