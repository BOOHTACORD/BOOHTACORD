import { createPinia, disposePinia } from 'pinia'
import { createSSRApp, onServerPrefetch, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { useTopologyStore } from '../channel/topology_store'
import { useDirectMessageCandidateStore } from '../direct_message/direct_message_candidate_store'
import { useWorkspaceNavigation } from './workspace_navigation'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

async function setup() {
  const pinia = createPinia()
  const finished = deferred<void>()
  const selectChannel = vi.fn()
  const selectMessage = vi.fn()
  let navigation!: ReturnType<typeof useWorkspaceNavigation>
  const app = createSSRApp({
    setup() {
      // Keep synchronous view watchers mounted until the request resolves.
      onServerPrefetch(() => finished.promise)
      navigation = useWorkspaceNavigation(
        'MEMBER', ref(null), useTopologyStore(), selectChannel, selectMessage,
      )
      return () => null
    },
  })
  const render = renderToString(app.use(pinia))
  onTestFinished(async () => {
    finished.resolve()
    await render
    disposePinia(pinia)
  })
  const openCandidate = vi.spyOn(useDirectMessageCandidateStore(pinia), 'open')
  const refresh = vi.spyOn(navigation.directMessageStore, 'refreshNavigation').mockResolvedValue()
  const openThread = vi.spyOn(navigation.directMessageStore, 'open').mockResolvedValue()
  return { navigation, openCandidate, refresh, openThread, selectMessage, selectChannel }
}

describe('workspace DM navigation', () => {
  it.each(['dm-id', null])('ignores a stale member response (%s) after opening settings', async id => {
    const { navigation, openCandidate, refresh, openThread } = await setup()
    const candidate = deferred<string | null>()
    openCandidate.mockReturnValue(candidate.promise)
    const pending = navigation.openDirectMessageFromMember('participant')
    navigation.togglePanel('profile')
    candidate.resolve(id)
    await pending

    expect(navigation.activePanel.value).toBe('profile')
    expect(navigation.directMessageStore.error).toBeNull()
    expect(refresh).not.toHaveBeenCalled()
    expect(openThread).not.toHaveBeenCalled()
  })

  it('keeps the selected voice room if the DM list arrives late', async () => {
    const { navigation, refresh, openThread, selectChannel, selectMessage } = await setup()
    const list = deferred<void>()
    refresh.mockReturnValue(list.promise)
    const pending = navigation.selectOpenedDirectMessage('older')
    const room = { id: 'voice', name: 'Room', kind: 'VOICE', position: 0, admissionClosed: false } as const
    navigation.selectChannel(room)
    list.resolve()
    await pending

    expect(selectChannel).toHaveBeenCalledWith(room)
    expect(navigation.sidebarSection.value).toBe('channels')
    expect(selectMessage).not.toHaveBeenCalled()
    expect(openThread).not.toHaveBeenCalled()
  })

  it('keeps a newer DM when a previous member request finishes refreshing', async () => {
    const { navigation, openCandidate, refresh, openThread, selectMessage } = await setup()
    const list = deferred<void>()
    const started = deferred<void>()
    refresh.mockImplementation(() => {
      started.resolve()
      return list.promise
    })
    openCandidate.mockResolvedValue('older')
    const pending = navigation.openDirectMessageFromMember('participant')
    await started.promise
    navigation.selectDirectMessage('newer')
    list.resolve()
    await pending

    expect(selectMessage.mock.calls).toEqual([['newer']])
    expect(openThread.mock.calls).toEqual([['newer']])
  })

  it('honors a switch to the channels tab while waiting for the member', async () => {
    const { navigation, openCandidate, refresh, openThread } = await setup()
    const candidate = deferred<string | null>()
    openCandidate.mockReturnValue(candidate.promise)
    const pending = navigation.openDirectMessageFromMember('participant')
    navigation.sidebarSection.value = 'channels'
    candidate.resolve('dm-id')
    await pending

    expect(navigation.sidebarSection.value).toBe('channels')
    expect(refresh).not.toHaveBeenCalled()
    expect(openThread).not.toHaveBeenCalled()
  })

  it('opens the current member conversation after refresh', async () => {
    const { navigation, openCandidate, refresh, openThread, selectMessage } = await setup()
    openCandidate.mockResolvedValue('dm-id')
    await navigation.openDirectMessageFromMember('participant')

    expect(refresh).toHaveBeenCalledOnce()
    expect(selectMessage).toHaveBeenCalledWith('dm-id')
    expect(openThread).toHaveBeenCalledWith('dm-id')
  })
})
