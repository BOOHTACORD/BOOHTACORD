import { describe, expect, it } from 'vitest'
import { deferred, setup } from './workspace_dm_navigation.fixture'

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
    expect(navigation.directMessageStore.memberOpenError).toBeNull()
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

  it('keeps the previous history and its error when opening another member fails', async () => {
    const { navigation, openCandidate, openThread } = await setup()
    const store = navigation.directMessageStore
    store.directMessageId = 'previous'
    store.error = 'history'
    openCandidate.mockResolvedValue(null)
    await navigation.openDirectMessageFromMember('participant')
    expect(store.directMessageId).toBe('previous')
    expect(store.error).toBe('history')
    expect(store.memberOpenError).toBeTruthy()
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
