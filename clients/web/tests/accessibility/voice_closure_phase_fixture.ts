import { type Locator, type Page, type Request, expect } from '@playwright/test'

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

// Issue #965 U18 B packet 1: the payload builder grew an optional phase (default unchanged) so the
// vocabulary spec can walk the whole measured matrix through the same held-GET harness, and the
// harness gained a network decision that loses the request instead of answering it.
export const closurePayload = (options: { phase?: 'open' | 'revoke_pending' | 'room_empty' | 'finalized'; revocations?: number; roomEmpty?: boolean | null } = {}) => ({
  phase: options.phase ?? 'revoke_pending', admission_closed: (options.phase ?? 'revoke_pending') !== 'open',
  pending_revocations: options.revocations ?? 1,
  room_empty: options.roomEmpty ?? null, checked_at: new Date().toISOString(),
})

export type ClosureDecision = { kind: 'release'; payload: unknown } | { kind: 'fail'; status: number } | { kind: 'abort' } | { kind: 'network' }

// Issue #965 U18 B packet-2 follow-up (identity fence): every inspection request is tracked
// individually, so an account-switch abort settles only its own generation and a test can observe
// the previous account's fenced request without disturbing the new account's own GET. The id-based
// release/fail/network keep their accepted meaning — the latest held request of that channel.
export interface ClosureRequest {
  id: string
  aborted: boolean
  settled: boolean
  request: Request
  decide(decision: ClosureDecision): void
  release(payload?: unknown): void
  fail(status?: number): void
  network(): void
}

export interface ClosureHarness {
  requests: ClosureRequest[]
  release(id: string, payload?: unknown): void
  fail(id: string, status?: number): void
  network(id: string): void
}

const closureIdOf = (url: string): string | null => {
  const match = new URL(url).pathname.match(/voice-channels\/([^/]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

export async function routeClosure(page: Page): Promise<ClosureHarness> {
  const harness: ClosureHarness = {
    requests: [],
    release(id, payload = closurePayload()) { held(id).release(payload) },
    fail(id, status = 500) { held(id).fail(status) },
    network(id) { held(id).network() },
  }
  const held = (id: string): ClosureRequest => {
    const request = [...harness.requests].reverse().find(entry => entry.id === id && !entry.settled)
    if (!request) throw new Error(`no held closure request for ${id}`)
    return request
  }
  page.on('requestfailed', failed => {
    const id = closureIdOf(failed.url()); if (!id) return
    const entry = harness.requests.find(item => item.request === failed)
      ?? [...harness.requests].reverse().find(item => item.id === id && !item.settled)
    if (!entry) return
    entry.aborted = true
    entry.decide({ kind: 'abort' })
  })
  await page.route('**/api/v1/admin/voice-channels/*/closure', async route => {
    const id = closureIdOf(route.request().url())
    if (!id) return route.fulfill({ status: 404, body: '' })
    let settle!: (decision: ClosureDecision) => void
    const decision = new Promise<ClosureDecision>(resolve => { settle = resolve })
    const entry: ClosureRequest = {
      id, aborted: false, settled: false, request: route.request(),
      decide: (kind: ClosureDecision) => { if (!entry.settled) { entry.settled = true; settle(kind) } },
      release: (payload = closurePayload()) => entry.decide({ kind: 'release', payload }),
      fail: (status = 500) => entry.decide({ kind: 'fail', status }),
      network: () => entry.decide({ kind: 'network' }),
    }
    harness.requests.push(entry)
    const outcome = await decision
    if (outcome.kind === 'abort') return
    if (outcome.kind === 'network') await route.abort()
    else if (outcome.kind === 'fail') await route.fulfill({ status: outcome.status, body: '' })
    else await route.fulfill({ json: outcome.payload })
  })
  return harness
}

// Issue #965 U18 B packet 1: the measured server phase details now live behind the collapsed
// «Технические сведения» disclosure, so the #952 assertions keep their exact texts but reach them
// through an explicit expansion of the details instead of assuming they render open.
export async function expandTechnicalDetails(region: Locator): Promise<void> {
  const details = region.locator('details')
  await expect(details).toHaveCount(1)
  const open = await details.evaluate(element => (element as HTMLDetailsElement).open)
  if (!open) await region.locator('summary').click()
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
  await expandTechnicalDetails(region)
  await expect(region.getByText('Комната пуста: не подтверждено')).toBeVisible()
  return { traps, closure, control, region }
}