import { effectScope, nextTick, reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import type { TopologyChannel } from '../channel/topology_client'
import { useConversationScreenState } from './use_conversation_screen_state'
import type { ScreenViewerCard } from './screen_viewer_controller'

function channel(id: string, kind: 'TEXT' | 'VOICE'): TopologyChannel {
  return { id, kind, name: id, position: 0, admissionClosed: false }
}

function selectedScreen(): ScreenViewerCard {
  return { hasAudio: true, id: 'remote:screen', participantId: 'remote', participantName: 'Участник', isLocal: false }
}

describe('screen mini player state', () => {
  it('requires an explicit pin before continuing remote playback during navigation', () => {
    const props = reactive({
      visible: true,
      channel: channel('voice', 'VOICE') as TopologyChannel | null,
      activeVoiceChannel: channel('voice', 'VOICE') as TopologyChannel | null,
      directMessage: null,
      selectedScreenStreamId: 'remote:screen' as string | null,
      screenViewerCards: [selectedScreen()],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })

    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.miniVisible.value).toBe(false)
    expect(state.pinned.value).toBe(false)
    state.togglePin()
    props.channel = channel('text', 'TEXT')
    props.visible = false
    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.miniVisible.value).toBe(true)
    scope.stop()
  })

  it('reuses the same viewer reference through voice, text and return navigation', async () => {
    const voice = channel('voice', 'VOICE')
    const props = reactive({
      visible: true,
      channel: voice as TopologyChannel | null,
      activeVoiceChannel: voice as TopologyChannel | null,
      directMessage: null,
      selectedScreenStreamId: 'remote:screen' as string | null,
      screenViewerCards: [selectedScreen()],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    const viewer = { selectStream: vi.fn() }
    state.screenViewerRef.value = viewer

    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.miniVisible.value).toBe(false)
    state.togglePin()
    state.screenExpanded.value = true
    props.channel = channel('text', 'TEXT')
    props.visible = false
    await nextTick()
    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.miniVisible.value).toBe(true)
    expect(state.screenExpanded.value).toBe(false)
    expect(state.screenViewerRef.value).toBe(viewer)
    expect(props.selectedScreenStreamId).toBe('remote:screen')

    props.channel = voice
    props.visible = true
    await nextTick()
    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.miniVisible.value).toBe(false)
    expect(state.screenViewerRef.value).toBe(viewer)
    expect(viewer.selectStream).not.toHaveBeenCalled()
    scope.stop()
  })

  it('expands the chat viewer and returns to the same mini player without reselecting', async () => {
    const props = reactive({ visible: true, channel: channel('text', 'TEXT'), activeVoiceChannel: channel('voice', 'VOICE'), directMessage: null,
      selectedScreenStreamId: 'remote:screen' as string | null, screenViewerCards: [selectedScreen()], screenViewerEnded: false })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    await nextTick()
    state.togglePin()
    state.screenExpanded.value = true
    await nextTick()
    expect(state.miniVisible.value).toBe(false)
    expect(state.keepVoiceRoom.value).toBe(true)
    expect(state.screenExpanded.value).toBe(true)
    state.screenExpanded.value = false
    await nextTick()
    expect(state.miniVisible.value).toBe(true)
    props.selectedScreenStreamId = null
    await nextTick()
    expect(state.screenExpanded.value).toBe(false)
    expect(state.keepVoiceRoom.value).toBe(false)
    expect(state.miniVisible.value).toBe(false)
    scope.stop()
  })

  it('removes the mini viewer after stop, logout or lease revoke', async () => {
    const props = reactive({
      visible: false,
      channel: channel('text', 'TEXT') as TopologyChannel | null,
      activeVoiceChannel: channel('voice', 'VOICE') as TopologyChannel | null,
      directMessage: null,
      selectedScreenStreamId: 'remote:screen' as string | null,
      screenViewerCards: [selectedScreen()],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    expect(state.miniVisible.value).toBe(false)
    state.togglePin()
    expect(state.miniVisible.value).toBe(true)
    state.screenExpanded.value = true
    props.activeVoiceChannel = null
    await nextTick()
    expect(state.screenExpanded.value).toBe(false)
    expect(state.keepVoiceRoom.value).toBe(false)
    expect(state.miniVisible.value).toBe(false)
    scope.stop()
  })
})

it('stops unpinned playback on navigation and never transfers pinning to a different source', async () => {
  const voice = channel('voice', 'VOICE')
  const props = reactive({ visible: true, channel: voice, activeVoiceChannel: voice, directMessage: null,
    selectedScreenStreamId: 'remote:screen', screenViewerCards: [selectedScreen()], screenViewerEnded: false })
  const scope = effectScope()
  const state = scope.run(() => useConversationScreenState(props))!
  props.channel = channel('text', 'TEXT')
  await nextTick()
  expect(state.keepVoiceRoom.value).toBe(false)
  expect(state.miniVisible.value).toBe(false)
  props.channel = voice
  state.togglePin()
  expect(state.pinned.value).toBe(true)
  props.selectedScreenStreamId = 'another'
  await nextTick()
  expect(state.pinned.value).toBe(false)
  scope.stop()
})