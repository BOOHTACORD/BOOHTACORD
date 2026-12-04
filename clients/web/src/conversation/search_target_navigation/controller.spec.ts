import { computed, effectScope, nextTick, reactive, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { SearchTarget } from '../../search/search_target_store'
import { useTextTargetNavigation } from './controller'

async function settle() { for (let i = 0; i < 8; i++) await nextTick() }

function fixture() {
  const channel = ref('channel-a'), filesOpen = ref(true), replyContextTarget = ref<string | null>('reply')
  const searchNavigationError = ref('old error')
  const view = { showMessage: vi.fn().mockResolvedValue(true), beginTargetNavigation: vi.fn(), endTargetNavigation: vi.fn() }
  const historyList = ref(view)
  const store = reactive({ channelId: 'channel-a', historyLoaded: true, openAround: vi.fn().mockResolvedValue(true), loadNewer: vi.fn().mockResolvedValue(undefined) })
  const searchTarget = reactive({ target: null as SearchTarget | null, clear: vi.fn(() => { searchTarget.target = null }) })
  const contextTarget = computed(() => searchTarget.target?.kind === 'CHANNEL' && searchTarget.target.conversationId === channel.value ? searchTarget.target : null)
  const scope = effectScope()
  scope.run(() => useTextTargetNavigation({ channelId: () => channel.value, contextTarget, historyList,
    store, filesOpen, replyContextTarget, searchNavigationError, searchTarget }))
  return { channel, filesOpen, replyContextTarget, searchNavigationError, view, store, searchTarget, scope }
}

describe('channel search navigation', () => {
  it('opens the target, displays it and ends navigation after clearing the search', async () => {
    const f = fixture()
    try {
      f.searchTarget.target = { kind: 'CHANNEL', conversationId: 'channel-a', messageId: 'message-a' }
      await settle()
      expect(f.store.openAround).toHaveBeenCalledWith('message-a')
      expect(f.store.loadNewer).toHaveBeenCalledOnce()
      expect(f.view.showMessage).toHaveBeenCalledWith('message-a')
      expect(f.searchTarget.clear).toHaveBeenCalledOnce()
      expect(f.view.beginTargetNavigation).toHaveBeenCalledOnce()
      expect(f.view.endTargetNavigation).toHaveBeenCalledOnce()
      expect(f.filesOpen.value).toBe(false)
      expect(f.replyContextTarget.value).toBeNull()
      expect(f.searchNavigationError.value).toBe('')
    } finally { f.scope.stop() }
  })

  it('does not apply an obsolete target after the channel changes', async () => {
    const f = fixture()
    let resolve!: (value: boolean) => void
    f.store.openAround.mockReturnValueOnce(new Promise<boolean>(done => { resolve = done }))
    try {
      f.searchTarget.target = { kind: 'CHANNEL', conversationId: 'channel-a', messageId: 'message-a' }
      await nextTick()
      f.channel.value = 'channel-b'; f.store.channelId = 'channel-b'
      resolve(true); await settle()
      expect(f.store.loadNewer).not.toHaveBeenCalled()
      expect(f.view.showMessage).not.toHaveBeenCalled()
      expect(f.searchTarget.clear).not.toHaveBeenCalled()
      expect(f.view.endTargetNavigation).toHaveBeenCalledOnce()
    } finally { f.scope.stop() }
  })
})
