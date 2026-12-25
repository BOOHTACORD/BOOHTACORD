import { effectScope } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { useConversationScreenState } from './use_conversation_screen_state'
import { screenProps } from './use_conversation_screen_state_support'

describe('conversation screen watch-owner readiness', () => {
  // Issue #963 U09 B cross-view follow-up: the roster offers watch-screen only while the pane's
  // real viewer owner is mounted to accept the dispatch — a DM or an open panel view unmounts it,
  // and the command must never be offered (nor silently consumed) against a missing owner.
  it('reports the real viewer owner only while its ref is mounted', () => {
    const props = screenProps()
    const scope = effectScope()
    let state!: ReturnType<typeof useConversationScreenState>
    scope.run(() => { state = useConversationScreenState(props) })

    expect(state.canWatchScreen()).toBe(false)
    state.screenViewerRef.value = { selectStream: vi.fn() } as never
    expect(state.canWatchScreen()).toBe(true)
    state.screenViewerRef.value = null
    expect(state.canWatchScreen()).toBe(false)
    scope.stop()
  })
})