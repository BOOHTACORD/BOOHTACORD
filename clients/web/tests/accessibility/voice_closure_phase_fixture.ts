import { type Locator, type Page, expect } from '@playwright/test'

// Issue #952 packet-3g: the explicit voice closure-phase inspection of the real AdminVoiceClose
// phase-pending surface. Mounts the actual AdminPanel channels section with two closed voice
// channels and arms the independent phase-inspection endpoint with per-channel hold gates plus
// request-abort observation, while the close-admission mutation and the topology GET family are
// trapped so the phase control is provably a read-only single-GET owner. The measurement helpers
// (busy state, visible label, shared class) come from the accepted destructive-readback fixture.

export { busyStateOf, visibleLabelOf, hasSharedClassOf } from './admin_destructive_readback_fixture'

export const phaseTopology = { revision: 7, categories: [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    { id: 'voice-a', name: 'Голосовой А', kind: 'VOICE', position: 0, description: 'Описание', admissionClosed: true },
    { id: 'voice-b', name: 'Голосовой Б', kind: 'VOICE', position: 1, description: 'Описание', admissionClosed: true },
  ] },
] }

export const closurePayload = (options: { revocations?: number; roomEmpty?: boolean | null } = {}) => ({
  phase: 'revoke_pending', admission_closed: true, pending_revocations: options.revocations ?? 1,
  room_empty: options.roomEmpty ?? null, checked_at: new Date().toISOString(),
})

type ClosureDecision = { kind: 'release'; payload: unknown } | { kind: 'fail'; status: number } | { kind: 'abort' }

export interface ClosureHarness {
  requests: { id: string; aborted: boolean }[]
  release(id: string, payload?: unknown): void
  fail(id: string, status?: number): void
}

const closureIdOf = (url: string): string | null => {
  const match = new URL(url).pathname.match(/voice-channels\/([^/]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

export async function routeClosure(page: Page): Promise<ClosureHarness> {
  const pending = new Map<string, (decision: ClosureDecision) => void>()
  const aborted = new Map<string, (decision: ClosureDecision) => void>()
  const harness: ClosureHarness = {
    requests: [],
    release(id, payload = closurePayload()) {
      const decide = pending.get(id)
      if (!decide) throw new Error(`no held closure request for ${id}`)
      decide({ kind: 'release', payload })
    },
    fail(id, status = 500) {
      const decide = pending.get(id)
      if (!decide) throw new Error(`no held closure request for ${id}`)
      decide({ kind: 'fail', status })
    },
  }
  page.on('requestfailed', request => {
    const id = closureIdOf(request.url()); if (!id) return
    const entry = [...harness.requests].reverse().find(item => item.id === id); if (entry) entry.aborted = true
    aborted.get(id)?.({ kind: 'abort' }); aborted.delete(id)
  })
  await page.route('**/api/v1/admin/voice-channels/*/closure', async route => {
    const id = closureIdOf(route.request().url())
    if (!id) return route.fulfill({ status: 404, body: '' })
    harness.requests.push({ id, aborted: false })
    const decision = await new Promise<ClosureDecision>(resolve => { pending.set(id, resolve); aborted.set(id, resolve) })
    pending.delete(id); aborted.delete(id)
    if (decision.kind === 'abort') return
    if (decision.kind === 'fail') await route.fulfill({ status: decision.status, body: '' })
    else await route.fulfill({ json: decision.payload })
  })
  return harness
}

export async function routeTraps(page: Page): Promise<{ mutations: string[]; topology: number }> {
  const traps = { mutations: [] as string[], topology: 0 }
  await page.route('**/api/v1/admin/voice-channels/*/close-admission', async route => {
    traps.mutations.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', async route => { traps.topology++; await route.fulfill({ json: phaseTopology }) })
  return traps
}

export async function mountPhasePanel(page: Page, options: { width?: number; height?: number; scale?: number } = {}): Promise<void> {
  const { width = 1440, height = 900, scale = 1 } = options
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await page.evaluate(async ({ scale, categories }) => {
    const { createApp, h, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await import('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await import('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-layout' }, [h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), h(AdminPanel, { accountId: 'qa-admin', categories, revision: 7, section: 'channels' })])])]) }).use(createPinia()).mount('#mount')
  }, { scale, categories: phaseTopology.categories })
}

export const phaseRegionOf = (page: Page): Locator => page.getByRole('region', { name: 'Серверные фазы закрытия голосовой комнаты' })
export const phaseButtonOf = (page: Page): Locator => phaseRegionOf(page).getByRole('button')
export async function selectChannel(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Выбрать голосовой канал ${name}`, exact: true }).click()
}
export const rectOf = (control: Locator) => control.evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect()
  return { x, y, width, height }
})

export async function mountSettledPhase(page: Page) {
  const traps = await routeTraps(page)
  const closure = await routeClosure(page)
  await mountPhasePanel(page)
  await selectChannel(page, 'Голосовой А')
  const control = phaseButtonOf(page)
  await expect(control).toBeVisible()
  await expect.poll(() => closure.requests.length).toBe(1)
  closure.release('voice-a')
  const region = phaseRegionOf(page)
  await expect(region.getByText('Комната пуста: не подтверждено')).toBeVisible()
  return { traps, closure, control, region }
}