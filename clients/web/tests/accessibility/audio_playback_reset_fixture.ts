import { expect, type Locator, type Page } from '@playwright/test'

// The real AudioSettings playback surface under the real volume owner: the real
// createVoiceVolumeControls + VoiceVolumePreferences run against an injected fixture-account
// loader and an in-memory preference storage seeded with participant 175 / screen 80, so the
// reset admission, busy-label, focus and single-save contracts run against the product
// pipeline without hardware, a real account session or real localStorage writes.
// getUserMedia and enumerateDevices stay blocked and counted.

export const IDLE_LABEL = 'Сбросить громкость участников и трансляций'
export const BUSY_LABEL = 'Сбрасываем громкость…'
export const RESET_ERROR = 'Не удалось сбросить настройки громкости.'
const ACCOUNT = 'qa-playback-owner'
const PEER = 'qa-peer-1'
const SEED = `voice-volume:v2:${ACCOUNT}`

export interface AudioPlaybackMountOptions { width?: number; height?: number; scale?: number }

export async function mountAudioPlaybackReset(page: Page, options: AudioPlaybackMountOptions = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.addInitScript(() => {
    let requests = 0
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { requests += 1; throw new Error('hardware is prohibited in fixture') } })
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', { value: async () => [] })
    Object.assign(window, { __qaHardwareRequests: () => requests })
  })
  await page.route('**/api/**', route => route.fulfill(route.request().url().endsWith('/auth/session') ? { json: { account_id: ACCOUNT, role: 'MEMBER' } } : { status: 401, body: '' }))
  await page.goto('/')
  await page.evaluate(async scale => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AudioSettings } = await load('/src/voice/AudioSettings.vue')
    const { createVoiceVolumeControls } = await load('/src/voice/participant_volume/controls.ts')
    const { VoiceVolumePreferences } = await load('/src/voice/participant_volume/preferences.ts')
    const { describeAudioProcessing } = await load('/src/voice/audio_processing_diagnostics.ts')
    const processing = { autoGainControl: false, echoCancellation: true, noiseSuppressionMode: 'browser' as const }
    const values = new Map<string, string>([[`voice-volume:v2:qa-playback-owner`, JSON.stringify({ version: 2, legacy: false, volumes: { 'qa-peer-1': { participant: 175, screen: 80 } } })]])
    let calls = 0, saves = 0
    let lookupHold = Promise.resolve()
    let releaseLookup = () => {}, rejectLookup = (_reason: Error) => {}
    const preferences = new VoiceVolumePreferences({ getItem: key => values.get(key) ?? null, setItem: (key, value) => { saves += 1; values.set(key, value) } })
    const controls = createVoiceVolumeControls({ participantCards: () => null, remoteVoices: () => null, screenViewer: () => null }, async () => { calls += 1; await lookupHold; return { accountId: 'qa-playback-owner' } }, preferences)
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    const app = createApp({ setup: () => () => h('main', { class: 'workspace-main-panel workspace-main-panel--audio', style: { minHeight: '100vh', minWidth: 0 } }, [
      h(AudioSettings, { activationError: null, activationMode: 'VAD', processingDiagnostics: describeAudioProcessing(processing), devices: { inputs: [{ id: 'default', label: 'Системный микрофон' }], outputs: [{ id: 'default', label: 'Системный динамик' }] }, error: null, state: 'READY', connected: false, pttKey: null, processing, resetAudioVolumes: controls.reset, volumeWarning: controls.error.value }),
    ]) })
    app.use(createPinia()).mount('#mount')
    Object.assign(window, { __qaPlayback: {
      arm: () => { lookupHold = new Promise<void>((resolve, reject) => { releaseLookup = resolve; rejectLookup = reject }); lookupHold.catch(() => {}) },
      releaseLookup: () => releaseLookup(), rejectLookup: () => rejectLookup(new Error('fixture lookup rejection')),
      unmount: () => { app.unmount(); controls.dispose() },
      stats: () => ({ calls, saves, hardwareRequests: (window as any).__qaHardwareRequests() }),
      levels: () => { const raw = values.get(`voice-volume:v2:qa-playback-owner`); const volumes = raw ? (JSON.parse(raw) as { volumes: Record<string, { participant: number; screen: number }> }).volumes : {}; return volumes['qa-peer-1'] ?? { participant: 100, screen: 100 } },
    } })
  }, options.scale ?? 1)
  await expect(resetOf(page)).toBeVisible()
  await expect(resetOf(page)).toBeEnabled()
}

export const resetOf = (page: Page): Locator => page.locator('.audio-playback-section button')
export const visibleResetLabel = (reset: Locator): Locator => reset.locator('.action-button__label:not(.action-button__label--hidden)')
export const playback = (page: Page, call: string): Promise<any> => page.evaluate(name => (window as any).__qaPlayback[name](), call)

export async function assertNoHorizontalOverflow(page: Page, width: number): Promise<void> {
  const excess = await page.evaluate(() => {
    const root = document.documentElement, settings = document.querySelector<HTMLElement>('.audio-settings')!
    const card = document.querySelector<HTMLElement>('.audio-playback-section')!, owner = document.querySelector<HTMLElement>('.audio-playback-section .audio-device-section')!
    return [root.scrollWidth - root.clientWidth, settings.scrollWidth - settings.clientWidth, card.scrollWidth - card.clientWidth, owner.scrollWidth - owner.clientWidth]
  })
  expect(excess[0], `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
  expect(excess[1], `${width}px no horizontal audio-settings overflow`).toBeLessThanOrEqual(1)
  expect(excess[2], `${width}px no horizontal playback-card overflow`).toBeLessThanOrEqual(1)
  expect(excess[3], `${width}px no horizontal reset-owner overflow`).toBeLessThanOrEqual(1)
}

// The desktop playback card keeps its original two-column relationship: the reset stays in the
// ~380 grid track and the explanation sits to its right on the same row, never stacked below.
export async function assertDesktopTwoColumn(page: Page, reset: Locator): Promise<void> {
  const explanation = page.locator('.audio-playback-section .audio-device-section > p').first()
  const [box, note] = await Promise.all([reset.boundingBox(), explanation.boundingBox()])
  expect(Math.abs(box!.width - 380), 'the desktop reset keeps the ~380 grid track').toBeLessThanOrEqual(90)
  expect(note!.x, 'the explanation sits right of the reset').toBeGreaterThanOrEqual(box!.x + box!.width - 1)
  expect(box!.y, 'the reset and the explanation share the row').toBeLessThan(note!.y + note!.height)
  expect(note!.y, 'the reset and the explanation share the row').toBeLessThan(box!.y + box!.height)
}