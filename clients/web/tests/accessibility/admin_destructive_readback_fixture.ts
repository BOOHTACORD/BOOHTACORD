import { type Locator, type Page, expect } from '@playwright/test'

// Issue #952 packet-3e9: the two remaining channel-topology explicit readback consumers — the
// text-archive «Повторить обновление списка» and the voice-close «Проверить состояние» — join the
// accepted shared readback admission. On the real AdminPanel the actual useTopologyStore loading
// flows as topologyRefreshing and the real @topology-changed -> store.refresh() route is the single
// GET family, so the archive/voice retry triggers wire to the parent :admit-readback through the
// accepted createChannelReadback owner helper and one synchronous admission spans all five owners.
// Counter mode (store: false) stands a window counter in for the refetch and proves the standalone
// fallback. The base revision is 7 with a single channel of the selected kind already chosen.

export const initialTopology = (kind: 'TEXT' | 'VOICE', admissionClosed = false) => ({ revision: 7, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    kind === 'TEXT'
      ? { id: 'text-b', name: 'QA канал', kind: 'TEXT', position: 0, description: 'Описание', admissionClosed: false }
      : { id: 'voice-a', name: 'Голосовой А', kind: 'VOICE', position: 0, description: 'Описание', admissionClosed },
  ] },
] })

export const serverTopology = (revision: number, kind: 'TEXT' | 'VOICE', admissionClosed = false) => ({ revision, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: kind === 'TEXT'
    ? [{ id: 'text-b', name: 'QA канал', kind: 'TEXT', position: 0, admission_closed: false, unread_count: 0, mention_count: 0 }]
    : [{ id: 'voice-a', name: 'Голосовой А', kind: 'VOICE', position: 0, admission_closed: admissionClosed }] },
] })

export const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

const dangerForm = '.admin-topology-danger form.admin-topology-form'
export const dangerFormOf = (page: Page): Locator => page.locator(dangerForm)
export const dangerSubmitOf = (page: Page): Locator => dangerFormOf(page).locator(':scope > button[type="submit"]')
export const dangerRetryOf = (page: Page): Locator => dangerFormOf(page).locator(':scope > button[type="button"]')

export const busyStateOf = (control: Locator) => control.evaluate(element => ({ disabled: (element as HTMLButtonElement).disabled, busy: element.getAttribute('aria-busy') }))
export const visibleLabelOf = (control: Locator) => control.evaluate(element => [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible').map(span => span.textContent).join(''))
export const hasSharedClassOf = (control: Locator) => control.evaluate(element => element.classList.contains('action-button') && element.classList.contains('action-button--secondary'))

export async function mountDestructiveReadback(page: Page, options: { kind: 'TEXT' | 'VOICE'; store?: boolean; admissionClosed?: boolean; width?: number; height?: number; scale?: number } = { kind: 'TEXT' }): Promise<void> {
  const { kind } = options
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.goto('/')
  await page.evaluate(async ({ kind, admissionClosed, scale, store, initial }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    const shell = (panel: Parameters<typeof h>[1]) => h('main', { class: 'main', style: { height: '100vh' } }, [
      h('div', { class: 'workspace-main-layout' }, [
        h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), panel])
      ])
    ])
    if (store) {
      const { useTopologyStore } = await import('/src/channel/topology_store.ts')
      const pinia = createPinia(), topologyStore = useTopologyStore(pinia)
      topologyStore.topology = initial
      createApp({ render: () => shell(h(AdminPanel, { accountId: 'qa-admin', categories: topologyStore.topology?.categories ?? [], revision: topologyStore.topology?.revision ?? 0, section: 'channels', topologyRefreshing: topologyStore.loading, onTopologyChanged: () => { void topologyStore.refresh() } })) }).use(pinia).mount('#mount')
    } else {
      createApp({ render: () => shell(h(AdminPanel, { accountId: 'qa-admin', categories: initial.categories, revision: initial.revision, section: 'channels',
        onTopologyChanged: () => { const w = window as unknown as { __dangerChanges?: number }; w.__dangerChanges = (w.__dangerChanges ?? 0) + 1 } })) }).use(createPinia()).mount('#mount')
    }
  }, { kind, admissionClosed: options.admissionClosed ?? false, scale: options.scale ?? 1, store: options.store ?? true, initial: initialTopology(kind, options.admissionClosed ?? false) })
  const channel = page.getByRole('button', { name: kind === 'VOICE' ? 'Выбрать голосовой канал Голосовой А' : 'Выбрать текстовый канал QA канал', exact: true })
  await expect(channel).toBeVisible()
  await channel.click()
  await expect(page.locator('.admin-topology-inspector > header > h3')).toBeVisible()
}