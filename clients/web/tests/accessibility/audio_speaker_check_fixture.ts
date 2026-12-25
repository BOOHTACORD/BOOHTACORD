import { expect, type Locator, type Page } from '@playwright/test'
import { routes } from '../microcopy/routes'

// The real speaker check under two real mounts, with every media API it can reach replaced before
// page load: AudioContext with its oscillator, gain and stream-destination nodes, and Audio, are
// counted fakes whose play() stays deferred until the test releases it, so the owner's actual
// signal lifecycle, admission, status, cleanup and focus semantics run against the product code
// without hardware, permissions, real capture or audible sound. The settings-hierarchy fixture is
// the real audio surface; the harness mounts the same owner directly so a held signal can also be
// invalidated by an output change or an unmount, which the static settings fixture cannot do.
export const IDLE_LABEL = 'Тестовый звук'
export const BUSY_LABEL = 'Идёт сигнал…'
export const PENDING = 'Воспроизводим короткий сигнал…'
export const PLAYED = 'Сигнал воспроизведён. Если его не слышно, проверьте громкость и динамик.'

const replaceMedia = (): void => {
  const w = window as any
  const stats = { contexts: 0, closes: 0, plays: 0, pauses: 0, toneStarts: 0, toneStops: 0, captures: 0, cleanup: 0, sinkIds: [] as string[] }
  let release: (() => void) | null = null
  let fail: ((cause: Error) => void) | null = null
  const destination = { stream: { id: 'qa-speaker-destination' } }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => { stats.captures += 1; return new Promise(() => {}) } })
  w.AudioContext = class {
    constructor() { stats.contexts += 1 }
    createMediaStreamDestination() { return destination }
    createOscillator() { return { frequency: { value: 0 }, connect: (next: unknown) => next, start() { stats.toneStarts += 1 }, stop() { stats.toneStops += 1 } } }
    createGain() { return { gain: { value: 0 }, connect: (next: unknown) => next } }
    resume() { return Promise.resolve() }
    close() { stats.closes += 1; return Promise.resolve() }
  }
  w.Audio = class {
    constructor() {
      let source: unknown = null
      Object.defineProperty(this, 'srcObject', { get: () => source, set: (value: unknown) => { source = value; if (value === null) stats.cleanup += 1 } })
    }
    play() { stats.plays += 1; return new Promise<void>((resolve, reject) => { release = () => resolve(); fail = reject }) }
    pause() { stats.pauses += 1 }
    setSinkId(deviceId: string) { stats.sinkIds.push(deviceId); return Promise.resolve() }
  }
  w.__qaSpeaker = {
    stats: () => ({ ...stats, sinkIds: stats.sinkIds.slice() }),
    release: () => release?.(),
    fail: (message: string) => fail?.(new Error(message)),
  }
}

export interface SpeakerCheckMount { width?: number; height?: number; scale?: number }

export async function openSpeakerCheck(page: Page, options: SpeakerCheckMount = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.addInitScript(replaceMedia)
  await routes(page)
  await page.goto(`/tests/settings_hierarchy/fixture.html?surface=audio&scale=${(options.scale ?? 1) * 100}`)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Настройки аудио', exact: true })).toBeVisible()
  await expect(speakerTrigger(page)).toBeVisible()
}

export async function openSpeakerHarness(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(replaceMedia)
  await page.route('**/api/**', route => route.fulfill({ status: 401, body: '' }))
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AudioDeviceCheck } = await import('/src/voice/AudioDeviceCheck.vue')
    const inputId = ref('default'), outputId = ref('qa-speaker-a')
    document.body.innerHTML = '<main class="workspace-main-panel workspace-main-panel--audio"><section id="mount"></section></main>'
    const app = createApp({ render: () => h(AudioDeviceCheck, { inputId: inputId.value, outputId: outputId.value, connected: false, processing: { autoGainControl: false, echoCancellation: true, noiseSuppressionMode: 'browser' } }) })
    Object.assign(window, { __qaSpeakerHarness: { unmount: () => app.unmount(), selectInput: (value: string) => { inputId.value = value }, selectOutput: (value: string) => { outputId.value = value } } })
    app.mount('#mount')
  })
  await expect(speakerTrigger(page)).toBeVisible()
}

// The actions row holds exactly the microphone trigger and this control, so the positional
// locators resolve to the native gc-button before the migration and to the shared ActionButton
// after it, while the busy swap changes the accessible name and must never drive a locator.
export const speakerTrigger = (page: Page): Locator => page.locator('.audio-device-check__actions > button').last()
export const micTrigger = (page: Page): Locator => page.locator('.audio-device-check__actions > button').first()
export const visibleLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')
export const speakerStatus = (page: Page): Locator => page.locator('.audio-device-check > p[role=status]').last()
export const speakerStats = (page: Page): Promise<Record<string, unknown>> => page.evaluate(() => (window as any).__qaSpeaker.stats())
export const releasePlay = (page: Page): Promise<void> => page.evaluate(() => (window as any).__qaSpeaker.release())
export const failPlay = (page: Page, message: string): Promise<void> => page.evaluate(text => (window as any).__qaSpeaker.fail(text), message)
export const dispatch = (control: Locator): Promise<void> => control.evaluate(element => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
export const burst = (control: Locator): Promise<void> => control.evaluate(element => { element.click(); element.click(); element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
export const boxOf = (control: Locator) => control.evaluate(element => { const box = element.getBoundingClientRect(); return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } })
export const exactBox = (control: Locator) => control.evaluate(element => element.getBoundingClientRect().toJSON())