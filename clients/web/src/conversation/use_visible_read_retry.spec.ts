import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useVisibleRead } from './use_visible_read'
import { TextReadCursorUnavailable } from './text_read_cursor_client'

vi.mock('vue', async () => ({
  ...await vi.importActual<typeof import('vue')>('vue'),
  onMounted: () => {},
  onBeforeUnmount: () => {},
}))

function visibleRoot(id: () => string): HTMLElement {
  const bounds = () => ({ top: 0, bottom: 100 })
  const viewport = {
    clientHeight: 100,
    getBoundingClientRect: bounds,
    querySelectorAll: () => [{ dataset: { messageId: id() }, getBoundingClientRect: bounds }],
  }
  return { querySelector: () => viewport } as unknown as HTMLElement
}

async function settle() { await Promise.resolve(); await Promise.resolve() }

describe('visible read unavailable retry', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps the cursor until manual scrolling reveals the first unread row', async () => {
    let visible = 'latest'
    const advance = vi.fn().mockResolvedValue(true)
    const owner = useVisibleRead({
      conversationId: () => 'chat', loadedConversationId: () => 'chat',
      messages: () => [{ id: 'latest' }, { id: 'first-unread' }],
      firstUnreadMessageId: () => 'first-unread', canRead: () => true,
      advance, refreshCounters: vi.fn(),
    })
    owner.readRoot.value = visibleRoot(() => visible)
    owner.queueVisibleRead(); await settle()
    expect(advance).not.toHaveBeenCalled()
    visible = 'first-unread'
    owner.queueVisibleRead(); await settle()
    expect(advance).toHaveBeenCalledExactlyOnceWith('chat', 'first-unread')
  })

  it('bounds retries for the unavailable TEXT cursor without marking it read', async () => {
    vi.useFakeTimers(); vi.setSystemTime(0)
    const conversation = ref('channel-a'), message = ref('message-a')
    const advance = vi.fn().mockRejectedValueOnce(new TextReadCursorUnavailable()).mockResolvedValue(true)
    const refreshCounters = vi.fn()
    const owner = useVisibleRead({
      conversationId: () => conversation.value, loadedConversationId: () => conversation.value,
      messages: () => [{ id: message.value }], canRead: () => true, advance, refreshCounters,
      retryDelay: error => error instanceof TextReadCursorUnavailable ? 30_000 : 0,
    })
    owner.readRoot.value = visibleRoot(() => message.value)
    owner.queueVisibleRead(); await settle()
    owner.queueVisibleRead(); await settle()
    expect(advance).toHaveBeenCalledTimes(1)
    expect(refreshCounters).not.toHaveBeenCalled()
    vi.setSystemTime(30_001)
    owner.queueVisibleRead(); await settle()
    expect(advance).toHaveBeenCalledTimes(2)
    expect(refreshCounters).toHaveBeenCalledTimes(1)
  })

  it('does not defer a new visible message or an unrelated transport failure', async () => {
    const message = ref('message-a')
    const advance = vi.fn().mockRejectedValueOnce(new TextReadCursorUnavailable())
      .mockRejectedValueOnce(new Error('network')).mockResolvedValue(true)
    const owner = useVisibleRead({
      conversationId: () => 'channel-a', loadedConversationId: () => 'channel-a',
      messages: () => [{ id: message.value }], canRead: () => true, advance, refreshCounters: () => {},
      retryDelay: error => error instanceof TextReadCursorUnavailable ? 30_000 : 0,
    })
    owner.readRoot.value = visibleRoot(() => message.value)
    owner.queueVisibleRead(); await settle()
    message.value = 'message-b'; await settle()
    owner.queueVisibleRead(); await settle()
    owner.queueVisibleRead(); await settle()
    expect(advance).toHaveBeenCalledTimes(3)
  })

  it('does not apply an old response after leaving and returning to the same channel', async () => {
    let resolveOld!: (value: boolean) => void
    const old = new Promise<boolean>(resolve => { resolveOld = resolve })
    const conversation = ref('channel-a'), refreshCounters = vi.fn()
    const advance = vi.fn().mockReturnValueOnce(old).mockResolvedValue(true)
    const owner = useVisibleRead({
      conversationId: () => conversation.value, loadedConversationId: () => conversation.value,
      messages: () => [{ id: 'message-a' }], canRead: () => true, advance, refreshCounters,
    })
    owner.readRoot.value = visibleRoot(() => 'message-a')
    owner.queueVisibleRead(); await settle()
    conversation.value = 'channel-b'; conversation.value = 'channel-a'
    owner.queueVisibleRead(); await settle()
    expect(advance).toHaveBeenCalledTimes(2)
    expect(refreshCounters).toHaveBeenCalledTimes(1)
    resolveOld(true); await settle()
    expect(refreshCounters).toHaveBeenCalledTimes(1)
  })
})
