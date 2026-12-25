import { expect, type Locator, type Page } from '@playwright/test'

// The real workspace owner under the real AudioSettings surface: useWorkspaceVoiceControls runs
// its actual loadInput -> load -> reconcileInput chain, while the input store's three stages are
// injected with synthetic hold promises and a synthetic permission-free catalogue, so the refresh
// admission, busy and focus contract runs against the product pipeline without hardware,
// permissions, real enumeration or real account writes. getUserMedia is blocked and counted.
// The legacyLoad option binds the component the way existing non-owner consumers do — an async
// onLoad handler that ignores the done callback — and remount re-enters the surface while the
// owner pipeline is held, so a rejected mount intent must settle without a second pipeline.
export const REFRESH_LABEL = 'Обновить устройства'
export const BUSY_LABEL = 'Ищем устройства…'
export const SCAN_ERROR = 'Не удалось прочитать список аудиоустройств.'

export interface AudioDeviceMountOptions { width?: number; height?: number; scale?: number; armBeforeMount?: boolean; legacyLoad?: boolean }

export async function mountAudioDeviceRefresh(page: Page, options: AudioDeviceMountOptions = {}): Promise<void> {
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 })
  await page.addInitScript(() => {
    let requests = 0
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { requests += 1; throw new Error('hardware is prohibited in fixture') } })
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', { value: async () => [] })
    Object.assign(window, { __qaHardwareRequests: () => requests })
  })
  await page.route('**/api/**', route => route.fulfill(route.request().url().endsWith('/auth/session') ? { json: { account_id: 'qa-device-owner', role: 'MEMBER' } } : { status: 401, body: '' }))
  await page.goto('/')
  await page.evaluate(async ({ scale, hold, legacy }) => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia, ref } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AudioSettings } = await load('/src/voice/AudioSettings.vue')
    const { useWorkspaceVoiceControls } = await load('/src/workspace/voice_controls.ts')
    const { useAudioSettingsStore } = await load('/src/voice/audio_settings_store.ts')
    const { listAudioDevices } = await load('/src/voice/audio_devices.ts')
    let loads = 0, scans = 0, reconciles = 0, serial = 1
    const permissions: unknown[] = []
    let inputHold = Promise.resolve(), scanHold = Promise.resolve()
    let releaseInput = () => {}, releaseScan = () => {}, rejectScan = (_reason: Error) => {}
    const arm = () => { inputHold = new Promise<void>(resolve => { releaseInput = resolve }); scanHold = new Promise<void>((resolve, reject) => { releaseScan = resolve; rejectScan = reject }); scanHold.catch(() => {}) }
    document.body.innerHTML = '<div id="mount"></div>'
    document.documentElement.style.fontSize = `${16 * scale}px`
    if (hold) arm()
    const pinia = createPinia()
    const app = createApp({ setup() {
      const audio = useAudioSettingsStore()
      const startInput = audio.loadInput, scan = audio.load, reconcile = audio.reconcileInput
      audio.loadInput = async (...args: any[]) => { loads += 1; await inputHold; return startInput(...args) }
      audio.load = async () => { scans += 1; const id = serial; return scan(() => listAudioDevices(async () => ({ getLocalDevices: async (kind: string, permission: false) => { permissions.push(permission); await scanHold; return [{ kind, deviceId: kind === 'audioinput' ? 'default' : 'output-fixture', label: `QA ${kind} ${id}`, groupId: 'qa', toJSON: () => ({}) }] } }))) }
      audio.reconcileInput = async (...args: any[]) => { reconciles += 1; return reconcile(...args) }
      const controls = useWorkspaceVoiceControls('qa-device-owner')
      const voice = controls.voiceConnection, activation = controls.voiceActivation
      const legacyLoad = async () => { await audio.loadInput(voice.setInputDevice); await audio.load(); await audio.reconcileInput(voice.setInputDevice) }
      const mountKey = ref(1)
      Object.assign(window, { __qaDevice: {
        arm, releaseInput: () => releaseInput(), releaseScan: () => releaseScan(), rejectScan: () => rejectScan(new Error('fixture scanner rejection')),
        nextCatalogue: () => (serial += 1),
        stats: () => ({ loads, scans, reconciles, permissions: [...permissions], state: audio.state, hardwareRequests: (window as any).__qaHardwareRequests() }),
        unmount: () => app.unmount(),
        remount: () => (mountKey.value += 1),
      } })
      return () => h('main', { class: 'workspace-main-panel workspace-main-panel--audio', style: { minHeight: '100vh', minWidth: 0 } }, [
        h(AudioSettings, { key: mountKey.value, activationError: activation.error, activationMode: activation.mode, processingDiagnostics: voice.audioProcessingDiagnostics, devices: audio.devices, error: audio.error, state: audio.state, connected: false, pttKey: activation.pttKey, processing: audio.processing, inputDeviceId: audio.selectedInput, inputWarning: audio.inputWarning, inputSwitching: audio.inputSwitching, onLoad: legacy ? legacyLoad : controls.loadAudioDevices, refreshing: legacy ? undefined : controls.refreshPending?.value ?? false }),
      ])
    } })
    app.use(pinia).mount('#mount')
  }, { scale: options.scale ?? 1, hold: options.armBeforeMount ?? false, legacy: options.legacyLoad ?? false })
  if (options.armBeforeMount) return
  await expect(page.getByRole('option', { name: 'QA audioinput 1', exact: true })).toHaveCount(1)
  await expect(refreshOf(page)).toBeEnabled()
  await page.waitForFunction(() => (window as any).__qaDevice.stats().reconciles === 1)
}

export const refreshOf = (page: Page): Locator => page.locator('.audio-device-section > header button')
export const visibleRefreshLabel = (refresh: Locator): Locator => refresh.locator('.action-button__label:not(.action-button__label--hidden)')
export const deviceStats = (page: Page) => page.evaluate(() => (window as any).__qaDevice.stats())