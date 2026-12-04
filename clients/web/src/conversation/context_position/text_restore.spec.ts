import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { restoreTextHistoryPosition } from './text_restore'

describe('text history position restoration', () => {
  it('does not load or restore an old channel after an asynchronous channel switch', async () => {
    let resolve!: (value: boolean) => void
    let channel = 'channel-a'
    const store = { openAround: vi.fn(() => new Promise<boolean>(done => { resolve = done })), loadNewer: vi.fn().mockResolvedValue(undefined) }
    const view = { beginTargetNavigation: vi.fn(), endTargetNavigation: vi.fn(), restoreMessagePosition: vi.fn() }
    const restoring = restoreTextHistoryPosition({ id: 'message-a', offset: 0 }, () => channel, ref(view), store)
    channel = 'channel-b'; resolve(true); await restoring
    expect(store.loadNewer).not.toHaveBeenCalled()
    expect(view.restoreMessagePosition).not.toHaveBeenCalled()
    expect(view.beginTargetNavigation).toHaveBeenCalledOnce()
    expect(view.endTargetNavigation).toHaveBeenCalledOnce()
  })
})
