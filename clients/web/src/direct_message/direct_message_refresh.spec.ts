import { createPinia, disposePinia } from 'pinia'
import { createSSRApp, onServerPrefetch, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it, vi } from 'vitest'

import { useTopologyStore } from '../channel/topology_store'
import { telemetrySession } from '../telemetry/action_scope/session'
import { useWorkspaceNavigation } from '../workspace/workspace_navigation'
import { useDirectMessageStore } from './direct_message_store'
import * as navigationClient from './direct_message_navigation_client'

it.each(['profile', 'selected', 'signout'] as const)(
  'late DM list failure cannot affect the next view after %s',
  async action => {
    const pinia = createPinia()
    const selected = vi.fn()
    let reject!: () => void
    const response = new Promise<never>((_, fail) => { reject = () => fail(new Error('offline')) })
    const load = vi.spyOn(navigationClient, 'loadDirectNavigation').mockReturnValue(response)
    let result!: { error: string | null; loading: boolean; listFailed: boolean }
    const app = createSSRApp({
      setup() {
        const nav = useWorkspaceNavigation('MEMBER', ref(null), useTopologyStore(), vi.fn(), selected)
        const store = nav.directMessageStore
        vi.spyOn(store, 'open').mockResolvedValue()
        onServerPrefetch(async () => {
          const pending = nav.selectOpenedDirectMessage('older')
          if (action === 'profile') nav.togglePanel('profile')
          if (action === 'selected') nav.selectDirectMessage('newer')
          if (action === 'signout') telemetrySession.reset()
          reject()
          await pending
          result = { error: store.error, loading: store.loadingNavigation, listFailed: Boolean(store.navigationError) }
        })
        return () => null
      },
    })
    try {
      await renderToString(app.use(pinia))
      expect(load).toHaveBeenCalledOnce()
      expect(result).toEqual({ error: null, loading: false, listFailed: action !== 'signout' })
      expect(selected.mock.calls).toEqual(action === 'selected' ? [['newer']] : [])
    } finally {
      load.mockRestore()
      disposePinia(pinia)
    }
  },
)

it('keeps shared refresh failures visible and preserves conversation errors on sidebar retry', async () => {
  const pinia = createPinia()
  const load = vi.spyOn(navigationClient, 'loadDirectNavigation').mockRejectedValue(new Error('offline'))
  try {
    const store = useDirectMessageStore(pinia)
    await store.refreshNavigation()
    expect(store.navigationError).toBeTruthy()
    expect(store.error).toBe(store.navigationError)
    store.error = 'send failed'
    await store.refreshNavigation(undefined, 'sidebar')
    expect(store.error).toBe('send failed')
    expect(store.navigationError).toBeTruthy()
  } finally {
    load.mockRestore()
    disposePinia(pinia)
  }
})
