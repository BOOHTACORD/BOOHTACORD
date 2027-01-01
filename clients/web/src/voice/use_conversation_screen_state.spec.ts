import { effectScope, nextTick, reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { useConversationScreenState } from './use_conversation_screen_state'
import { localScreen, voiceChannel } from './use_conversation_screen_state_support'

describe('conversation local screen preview', () => {
  it('opens the local screen when it becomes available and nothing else is selected', async () => {
    const props = reactive({
      visible: true,
      channel: voiceChannel(),
      activeVoiceChannel: null,
      directMessage: null,
      selectedScreenStreamId: null,
      screenViewerCards: [] as ReturnType<typeof localScreen>[],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    const selectStream = vi.fn()
    state.screenViewerRef.value = { selectStream } as never

    props.screenViewerCards.push(localScreen())
    await nextTick()
    await nextTick()

    expect(selectStream).toHaveBeenCalledWith('local:account:screen')
    scope.stop()
  })

  it('does not reopen a local preview after the user closes it', async () => {
    const props = reactive({
      visible: true,
      channel: voiceChannel(),
      activeVoiceChannel: null,
      directMessage: null,
      selectedScreenStreamId: 'local:account:screen' as string | null,
      screenViewerCards: [localScreen()],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    const selectStream = vi.fn()
    state.screenViewerRef.value = { selectStream } as never

    state.dismissLocalPreview()
    props.selectedScreenStreamId = null
    await nextTick()
    await nextTick()

    expect(selectStream).not.toHaveBeenCalled()
    scope.stop()
  })

  it('does not replace a remote selection or an ended remote stream with the local preview', async () => {
    const props = reactive({
      visible: true,
      channel: voiceChannel(),
      activeVoiceChannel: null,
      directMessage: null,
      selectedScreenStreamId: 'remote:screen' as string | null,
      screenViewerCards: [localScreen()],
      screenViewerEnded: false,
    })
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })
    const selectStream = vi.fn()
    state.screenViewerRef.value = { selectStream } as never

    props.selectedScreenStreamId = null
    props.screenViewerEnded = true
    await nextTick()
    await nextTick()

    expect(selectStream).not.toHaveBeenCalled()
    scope.stop()
  })
})

it('only adds a keyboard stop while joining the visible prejoin room', () => {
  const props = reactive({
    visible: true, channel: voiceChannel(), activeVoiceChannel: null as ReturnType<typeof voiceChannel> | null,
    directMessage: null, selectedScreenStreamId: null, screenViewerCards: [], screenViewerEnded: false,
  })
  const scope = effectScope()
  const state = scope.run(() => useConversationScreenState(props))!
  expect(state.voiceJoinRegion('JOINING')).toMatchObject({ role: 'region', tabindex: 0 })
  expect(state.voiceJoinRegion('CONNECTED')).toBeUndefined()
  props.visible = false
  expect(state.voiceJoinRegion('JOINING')).toBeUndefined()
  props.visible = true
  props.activeVoiceChannel = props.channel
  expect(state.voiceJoinRegion('JOINING')).toBeUndefined()
  scope.stop()
})
