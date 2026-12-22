import type { Page } from '@playwright/test'

export interface QaChannel { id: string; name: string; kind: 'TEXT' | 'VOICE'; position: number; admissionClosed: boolean }
export interface QaCategory { id: string; name: string; channels?: QaChannel[] }
export interface QaCounts { createGlobal: number; createInCategory: number; deleteCategory: number; changed: number }
export interface QaMountOptions {
  width?: number
  height?: number
  categories?: QaCategory[]
  permissions?: Partial<Record<string, boolean>>
  textScale?: number
  accountId?: string
}

export const textChannel = (id: string): QaChannel => ({ id, name: 'general', kind: 'TEXT', position: 0, admissionClosed: false })

export async function mountNavigation(page: Page, options: QaMountOptions = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async (options: QaMountOptions) => {
    const load = (path: string) => import(path)
    const [{ createApp, h, reactive }, { createPinia }, { default: ChannelNavigation }] = await Promise.all([
      load('/node_modules/.vite/deps/vue.js'),
      load('/node_modules/.vite/deps/pinia.js'),
      load('/src/channel/ChannelNavigation.vue'),
    ])
    type QaWindow = Window & {
      __qaCounts?: { createGlobal: number; createInCategory: number; deleteCategory: number; changed: number }
      __qaState?: { accountId: string; topology: { revision: number; categories: unknown[] }; permissions: Record<string, boolean> }
    }
    const qaWindow = window as QaWindow
    const counts = { createGlobal: 0, createInCategory: 0, deleteCategory: 0, changed: 0 }
    qaWindow.__qaCounts = counts
    document.body.innerHTML = '<button id="outside">Outside action</button><div id="mount"></div><button id="after">After menu</button>'
    const categories = (options.categories ?? [{ id: 'qa-general', name: 'General', channels: [] }])
      .map(({ id, name, channels }, position) => ({ id, name, position, channels: channels ?? [] }))
    const state = reactive({
      accountId: options.accountId ?? 'qa-context-menu',
      topology: { revision: 1, categories },
      permissions: {
        'category.create': true, 'category.delete': true,
        'channel.text.create': true, 'channel.text.delete': false,
        'channel.voice.create': true, 'channel.voice.delete': false,
        ...options.permissions,
      },
    })
    qaWindow.__qaState = state as QaWindow['__qaState']
    const app = createApp({
      render: () => h(ChannelNavigation, {
        accountId: state.accountId,
        topology: state.topology,
        voicePresence: null,
        permissions: state.permissions,
        onCreateGlobal: () => { counts.createGlobal += 1 },
        onCreateInCategory: () => { counts.createInCategory += 1 },
        onDeleteCategory: () => { counts.deleteCategory += 1 },
        onChanged: () => { counts.changed += 1 },
      }),
    })
    app.use(createPinia())
    app.mount('#mount')
    if (options.textScale) document.documentElement.style.fontSize = `${16 * options.textScale}px`
  }, options)
}

export async function focusedMenuLabel(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
}

export async function counts(page: Page): Promise<QaCounts> {
  return page.evaluate(() => (window as Window & { __qaCounts: QaCounts }).__qaCounts)
}