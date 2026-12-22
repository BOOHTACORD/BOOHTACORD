import { type Page } from '@playwright/test'

export type QaWindow = Window & {
  __qaSelects?: string[]
  __qaState?: {
    removeVoice: () => void
    revokeTextDelete: () => void
    bumpRevision: () => void
    setAccount: (accountId: string) => void
  }
}

// The mount is a bounded scroll surface so navigation scroll dismissal is testable.
export async function mountChannelMenuFixture(page: Page, channelCount = 2): Promise<() => number> {
  let mutations = 0
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    if (request.method() !== 'GET') {
      mutations++
      await route.fulfill({ json: {
        client_request_id: '11111111-1111-4111-8111-111111111111',
        topology_revision: 8,
        result: { resource_type: 'TEXT_CHANNEL', resource_id: 'channel-0', state: 'ARCHIVED' },
      } })
      return
    }
    await route.fulfill({ json: {} })
  })
  await page.goto('/')
  await page.evaluate(async count => {
    const load = (path: string) => import(path)
    const [{ createApp, h, ref }, { createPinia }, { default: Actions }] = await Promise.all([
      load('/node_modules/.vite/deps/vue.js'),
      load('/node_modules/.vite/deps/pinia.js'),
      load('/src/channel/member_topology/ChannelTopologyActions.vue'),
    ])
    const qaWindow = window as unknown as {
      __qaSelects: string[]
      __qaState: {
        removeVoice: () => void
        revokeTextDelete: () => void
        bumpRevision: () => void
        setAccount: (accountId: string) => void
      }
    }
    qaWindow.__qaSelects = []
    document.body.innerHTML = '<div id="mount" style="height: 320px; overflow: auto;"></div>'
    const kinds: Array<'TEXT' | 'VOICE'> = ['TEXT', 'VOICE']
    const channels = Array.from({ length: count }, (_, position) => ({
      id: `channel-${position}`,
      name: position === 0 ? 'Чат команды' : position === 1 ? 'Голосовая комната' : `Канал ${position + 1}`,
      kind: kinds[position % 2]!,
      position,
      admissionClosed: false,
    }))
    const accountId = ref('qa-channel-menu')
    const topology = ref({ revision: 7, categories: [{ id: 'cat-1', name: 'Общение', position: 0, channels }] })
    const permissions = ref<Record<string, boolean>>({
      'channel.text.create': false, 'channel.text.delete': true,
      'channel.voice.create': false, 'channel.voice.delete': true,
      'category.create': false, 'category.delete': false,
    })
    qaWindow.__qaState = {
      // Target removal at the same revision: the open menu must guard the dispatch itself.
      removeVoice: () => {
        topology.value = { revision: 7, categories: [{ id: 'cat-1', name: 'Общение', position: 0, channels: channels.filter(({ id }) => id !== 'channel-1') }] }
      },
      revokeTextDelete: () => { permissions.value = { ...permissions.value, 'channel.text.delete': false } },
      // A newer revision that keeps the same channel IDs must still invalidate an open menu.
      bumpRevision: () => {
        topology.value = { revision: 8, categories: [{ id: 'cat-1', name: 'Общение', position: 0, channels }] }
      },
      setAccount: (accountIdValue: string) => { accountId.value = accountIdValue },
    }
    const app = createApp({ render: () => h(Actions, {
      accountId: accountId.value, selectedChannelId: 'channel-0',
      topology: topology.value, permissions: permissions.value, voicePresence: null,
      onSelect: (channel: { id: string }) => { qaWindow.__qaSelects.push(channel.id) },
    }) })
    app.use(createPinia())
    app.mount('#mount')
  }, channelCount)
  return () => mutations
}

export const menu = (page: Page) => page.locator('.channel-context-menu')
export const selects = (page: Page) => page.evaluate(() => (window as unknown as { __qaSelects?: string[] }).__qaSelects ?? [])