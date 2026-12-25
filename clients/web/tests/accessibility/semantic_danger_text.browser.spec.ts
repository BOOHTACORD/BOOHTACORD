import { type Locator, expect, test } from '@playwright/test'

// #952 U05 packet-3f: ordinary danger/error text on the actual Web surfaces must render through
// the existing semantic --gc-danger-text token, never the raw --gc-danger pair, while the danger
// border on the destructive topology form keeps --gc-danger. Each measurement composites the real
// rendered ancestor backgrounds and text through a canvas without rounding; the negative control
// keeps the original pair below 4.5:1 exactly where the packet-3f r3 baseline recorded it failing.

const luminance = (rgba: number[]) => rgba.slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0)
const contrast = (first: number[], second: number[]) => { const lighter = luminance(first), darker = luminance(second); return (Math.max(lighter, darker) + .05) / (Math.min(lighter, darker) + .05) }
const channels = (value: string) => value.match(/\d+/g)!.slice(0, 3).map(Number)

async function measure(target: Locator) {
  await expect(target).toBeVisible()
  const paint = await target.evaluate(element => {
    const chain: Element[] = []
    for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node)
    const styles = chain.map(node => getComputedStyle(node)), style = styles.at(-1)!
    const backgrounds = styles.map(entry => entry.backgroundColor)
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    const composite = (colors: string[]) => { context.clearRect(0, 0, 1, 1); for (const color of colors) { context.fillStyle = color; context.fillRect(0, 0, 1, 1) } return [...context.getImageData(0, 0, 1, 1).data] }
    const root = getComputedStyle(document.documentElement)
    return { color: style.color, background: composite(backgrounds), foreground: composite([...backgrounds, style.color]), opacity: styles.map(entry => entry.opacity), images: styles.map(entry => entry.backgroundImage),
      danger: composite([...backgrounds, root.getPropertyValue('--gc-danger').trim()]), dangerText: composite([...backgrounds, root.getPropertyValue('--gc-danger-text').trim()]) }
  })
  expect(paint.background[3]).toBe(255); expect(paint.opacity.every(value => value === '1')).toBe(true); expect(paint.images.every(value => value === 'none')).toBe(true)
  return { ...paint, ratio: contrast(paint.foreground, paint.background), negative: contrast(paint.danger, paint.background), semantic: contrast(paint.dangerText, paint.background) }
}

function expectSemanticText(paint: Awaited<ReturnType<typeof measure>>, originalFails: boolean): void {
  expect(paint.foreground).toEqual(paint.dangerText)
  expect(paint.ratio).toBeGreaterThanOrEqual(4.5)
  expect(paint.semantic).toBeGreaterThanOrEqual(4.5)
  if (originalFails) expect(paint.negative).toBeLessThan(4.5)
}

test('actual topology error, closed-entry badge and danger heading render the semantic danger text', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/')
  await page.route('**/api/v1/admin/channels/qa-text', r => r.fulfill({ status: 503, body: '' }))
  await page.route('**/api/v1/admin/voice-channels/qa-voice/closure', r => r.fulfill({ status: 503, body: '' }))
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await load('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await load('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    const categories = [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [
      { id: 'qa-text', name: 'QA Текст', kind: 'TEXT', position: 0, description: 'Описание', admissionClosed: false },
      { id: 'qa-voice', name: 'QA Голос', kind: 'VOICE', position: 1, description: 'Описание', admissionClosed: true },
    ] }]
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-layout' }, [h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), h(AdminPanel, { accountId: 'qa-admin', categories, revision: 7, section: 'channels' })])])])}).use(createPinia()).mount('#mount')
  })
  const tree = page.locator('.admin-topology-tree__channel').filter({ hasText: 'QA Голос' })
  const badge = tree.locator('small')
  const paints = [await measure(badge)]
  await tree.hover(); paints.push(await measure(badge))
  await tree.click(); await page.mouse.move(1, 1); paints.push(await measure(badge))
  await page.locator('.admin-topology-tree__channel').filter({ hasText: 'QA Текст' }).click()
  const form = page.locator('.admin-topology-form').filter({ has: page.locator('input[name="channel-new-name"]') })
  await form.locator('input[name="channel-new-name"]').fill('Новое имя')
  await form.locator('button[type="submit"]').click()
  const error = form.getByRole('alert')
  await expect(error).toContainText('Не удалось переименовать канал')
  paints.push(await measure(error), await measure(page.getByRole('region', { name: 'Опасные действия' }).getByRole('heading')))
  for (const paint of paints) expectSemanticText(paint, true)
  const danger = page.getByRole('region', { name: 'Опасные действия' })
  const border = await danger.locator('form').evaluate(element => ({ edge: getComputedStyle(element).borderTopColor, token: getComputedStyle(document.documentElement).getPropertyValue('--gc-danger').trim() }))
  expect(border.edge).toBe('rgb(239, 68, 68)'); expect(border.token).toBe('#EF4444')
  expect(contrast(channels(border.edge), (await measure(danger.locator('form'))).background)).toBeGreaterThanOrEqual(3)
})

test('actual audio processing error state renders the semantic danger text over the rendered settings surface', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/')
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Processing } = await load('/src/voice/AudioProcessingSettings.vue')
    const { describeAudioProcessing } = await load('/src/voice/audio_processing_diagnostics.ts')
    const processing = { noiseSuppressionMode: 'rnnoise', autoGainControl: false, echoCancellation: true }
    const diagnostics = describeAudioProcessing(processing, undefined, { requestedMode: 'rnnoise', effectiveMode: 'unknown', status: 'error', fallbackReason: 'processor-error' })
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-layout' }, [h('div', { class: 'workspace-main-panel workspace-main-panel--audio' }, [h('div', { class: 'audio-settings' }, [h(Processing, { processing, diagnostics })])])])])}).use(createPinia()).mount('#mount')
  })
  const target = page.locator('.audio-processing-section').getByRole('alert')
  await expect(target).toContainText('Обработка микрофона остановлена')
  expectSemanticText(await measure(target), true)
})

test('actual member directory and account logout errors render the existing semantic danger text', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/v1/admin/accounts?*', r => r.fulfill({ status: 503, body: '' }))
  await page.goto('/')
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: AdminPanel } = await load('/src/admin/panel/AdminPanel.vue')
    const { default: Header } = await load('/src/shared/workspace_header/SettingsWorkspaceHeader.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('main', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-layout' }, [h('div', { class: 'workspace-main-panel workspace-main-panel--admin' }, [h(Header, { panel: 'admin', navExpanded: false }), h(AdminPanel, { accountId: 'qa-admin', categories: [], revision: 1, section: 'members' })])])])}).use(createPinia()).mount('#mount')
  })
  const admin = await measure(page.locator('.admin-directory .admin-error'))
  expectSemanticText(admin, false)
  await page.unrouteAll({ behavior: 'wait' })
  await page.route('**/api/v1/**', r => r.fulfill({ json: {} }))
  await page.goto('/')
  await page.evaluate(async () => {
    const load = (path: string) => import(path)
    const { createApp, h, createPinia } = await load('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: ProfileSettings } = await load('/src/identity/ProfileSettings.vue')
    const profile = { account_id: 'qa-self', login: 'qa-member', display_name: 'QA Участник', role: 'MEMBER' }
    document.body.innerHTML = '<div id="mount"></div>'
    createApp({ render: () => h('div', { class: 'main', style: { height: '100vh' } }, [h('div', { class: 'workspace-main-panel workspace-main-panel--profile' }, [h(ProfileSettings, { profile, loading: false, loadError: null, logoutError: 'Не удалось выйти из аккаунта.' })])]) }).use(createPinia()).mount('#mount')
  })
  await page.getByRole('tab', { name: 'Безопасность' }).click()
  const profile = await measure(page.locator('.profile-logout .profile-error'))
  expectSemanticText(profile, false)
})