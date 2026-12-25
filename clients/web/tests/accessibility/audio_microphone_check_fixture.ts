import { expect, type Locator, type Page } from '@playwright/test'
import { routes } from '../microcopy/routes'

// The real microphone check under two real mounts, with every media API it can reach replaced
// before page load: getUserMedia hands back a deferred promise over one fake track, AudioContext
// and Audio are counted fakes, so the owner's actual capture pipeline, generation invalidation,
// teardown, status and focus semantics run against the product code without hardware, permissions,
// real capture or sound. The settings-hierarchy fixture is the real audio surface; the harness
// mounts the same owner directly so a held check can also be invalidated by an input change or an
// unmount, which the static settings fixture cannot do.
export const IDLE_LABEL = 'Проверить микрофон'
export const ACTIVE_LABEL = 'Остановить проверку микрофона'
export const BUSY_LABEL = 'Запрос доступа…'
export const DENIED = 'Permission denied.'
export const OFF = 'Проверка микрофона выключена.'

const replaceMedia = (): void => {
  const w = window as any
  const stats = { requests: 0, stops: 0, closes: 0, contexts: 0, audios: 0, constraints: null as unknown }
  const listeners: EventListener[] = []
  let settle: { resolve: (stream: unknown) => void; reject: (cause: Error) => void } | null = null
  const track = {
    kind: 'audio', id: 'qa-microphone', readyState: 'live',
    stop: () => { stats.stops += 1 },
    addEventListener: (_type: string, listener: EventListener) => { listeners.push(listener) },
    removeEventListener: (_type: string, listener: EventListener) => { const at = listeners.indexOf(listener); if (at >= 0) listeners.splice(at, 1) },
    getSettings: () => ({ noiseSuppression: false }),
  }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    value: (constraints: unknown) => {
      stats.requests += 1
      stats.constraints = constraints
      return new Promise((resolve, reject) => { settle = { resolve, reject } })
    },
  })
  w.AudioContext = class {
    constructor() { stats.contexts += 1 }
    resume() { return Promise.resolve() }
    createMediaStreamSource() { return { connect: () => {}, disconnect: () => {} } }
    createAnalyser() { return { fftSize: 0, getByteTimeDomainData: (samples: Uint8Array) => samples.fill(128) } }
    close() { stats.closes += 1; return Promise.resolve() }
  }
  w.Audio = class {
    constructor() { stats.audios += 1 }
    play() { return Promise.resolve() }
    pause() {}
  }
  w.__qaMic = {
    stats: () => ({ ...stats }),
    grant: () => settle?.resolve({ getTracks: () => [track] }),
    deny: () => settle?.reject(new DOMException('Permission denied.', 'NotAllowedError')),
    end: () => listeners.slice().forEach(listener => listener(new Event('ended'))),
  }
}

export interface AudioCheckMount { width?: number; height?: number; scale?: number }

export async function openAudioCheck(page: Page, options: AudioCheckMount = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.addInitScript(replaceMedia)
  await routes(page)
  await page.goto(`/tests/settings_hierarchy/fixture.html?surface=audio&scale=${(options.scale ?? 1) * 100}`)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Настройки аудио', exact: true })).toBeVisible()
  await expect(micTrigger(page)).toBeVisible()
}

export async function openCheckHarness(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(replaceMedia)
  await page.route('**/api/**', route => route.fulfill({ status: 401, body: '' }))
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AudioDeviceCheck } = await import('/src/voice/AudioDeviceCheck.vue')
    const inputId = ref('default')
    document.body.innerHTML = '<main class="workspace-main-panel workspace-main-panel--audio"><section id="mount"></section></main>'
    const app = createApp({ render: () => h(AudioDeviceCheck, { inputId: inputId.value, outputId: 'default', connected: false, processing: { autoGainControl: false, echoCancellation: true, noiseSuppressionMode: 'browser' } }) })
    Object.assign(window, { __qaHarness: { unmount: () => app.unmount(), selectInput: (value: string) => { inputId.value = value } } })
    app.mount('#mount')
  })
  await expect(micTrigger(page)).toBeVisible()
}

export const micTrigger = (page: Page): Locator => page.locator('.audio-device-check__actions > button').first()
export const speakerTrigger = (page: Page): Locator => page.getByRole('button', { name: 'Тестовый звук', exact: true })
export const visibleLabel = (control: Locator): Locator => control.locator('.action-button__label:not(.action-button__label--hidden)')
export const micStatus = (page: Page): Locator => page.locator('.audio-device-check > p[role=status]').first()
export const micStats = (page: Page): Promise<Record<string, unknown>> => page.evaluate(() => (window as any).__qaMic.stats())
export const dispatch = (control: Locator): Promise<void> => control.evaluate(element => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
export const boxOf = (control: Locator) => control.evaluate(element => { const box = element.getBoundingClientRect(); return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } })
export const exactBox = (control: Locator) => control.evaluate(element => element.getBoundingClientRect().toJSON())