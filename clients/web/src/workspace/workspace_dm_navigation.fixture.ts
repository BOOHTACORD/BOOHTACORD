import { createPinia, disposePinia } from 'pinia'
import { createSSRApp, onServerPrefetch, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { onTestFinished, vi } from 'vitest'

import { useTopologyStore } from '../channel/topology_store'
import { useDirectMessageCandidateStore } from '../direct_message/direct_message_candidate_store'
import { useWorkspaceNavigation } from './workspace_navigation'

export function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

export async function setup() {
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
