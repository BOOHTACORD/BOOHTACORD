import { checkMinimumVoiceKeyboard } from './minimum_voice_keyboard'
import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import {
  ux2026BreakpointViewports,
  ux2026FunctionalViewports,
  ux2026RequiredViewports,
} from '../uiux_2026/viewport_matrix'

const patch = (page: Page, value: Record<string, unknown>) => page.evaluate(value => (window as any).__voiceFixture.patch(value), value)
const routedVoicePages = new WeakSet<Page>()
async function open(page: Page, width = 1440, scale = 100, scenario = '', height = 900) {
  await page.setViewportSize({ width, height })
  if (!routedVoicePages.has(page)) {
    await page.route('**/api/**', route => route.request().url().includes('/avatar')
      ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/><circle cx="20" cy="14" r="7" fill="#f4f5fa"/><path d="M7 39c1-9 6-14 13-14s12 5 13 14" fill="#f4f5fa"/></svg>' })
      : route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
    routedVoicePages.add(page)
  }
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}${scenario ? `&${scenario}` : ''}`)
  const trigger = page.getByTestId('voice-nearby-toggle')
  if (await trigger.isVisible()) await trigger.click()
  await expect(page.getByRole('group', { name: 'Управление голосом' })).toHaveCount(1)
  await expect(page.locator('.voice-nearby .voice-actions')).toBeVisible()
}

test('prejoin has two short explicit actions, retains listener mode and blocks double joins', async ({ page }) => {
  await open(page, 390)
  await patch(page, { active: false, state: 'IDLE' })
  const join = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(join).toBeVisible()
  await expect(page.getByRole('button', { name: 'Без микрофона', exact: true })).toBeEnabled()
  await join.focus(); await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Подключаемся…' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Без микрофона', exact: true })).toBeDisabled()
  await patch(page, { state: 'IDLE' })
  await page.getByRole('button', { name: 'Без микрофона', exact: true }).click()
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['join', 'listener'])
})

test('voice lease handoff proceeds without a confirmation dialog', async ({ page }, info) => {
  await open(page)
  await patch(page, { active: false, state: 'JOINING', transferRequired: true })

  const transferStatus = page.getByRole('status').filter({ hasText: 'Переносим голосовое подключение…' })
  await expect(transferStatus).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.voice-prejoin-actions')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('voice-transfer-progress.png') })

  await patch(page, { state: 'IDLE', transferRequired: false })
  await expect(page.locator('.voice-prejoin-actions').getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
})

test('empty voice roster centers its message and the dock hides voluntary-leave copy', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { active: false, state: 'IDLE' })
  const empty = page.locator('.voice-roster-empty')
  await expect(empty).toHaveText('Пока никого нет.')
  expect(await empty.evaluate(element => getComputedStyle(element).textAlign)).toBe('center')
  const centering = await page.evaluate(() => {
    const message = document.querySelector<HTMLElement>('.voice-roster-empty')!.getBoundingClientRect()
    const card = document.querySelector<HTMLElement>('.voice-prejoin-card')!.getBoundingClientRect()
    return { messageCenter: message.left + message.width / 2, cardCenter: card.left + card.width / 2 }
  })
  expect(Math.abs(centering.messageCenter - centering.cardCenter)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('empty-voice-roster.png') })

  await patch(page, { notice: { reason: 'VOLUNTARY_LEAVE', source: 'local', message: 'Голосовое подключение завершено.', explanation: '', reconnectAllowed: true } })
  await expect(page.getByTestId('voice-dock').getByText('Голосовое подключение завершено.', { exact: true })).toHaveCount(0)
  await patch(page, { notice: { reason: 'KICK', source: 'server', message: 'Администратор отключил вас от голосового канала.', explanation: '', reconnectAllowed: true } })
  await expect(page.getByTestId('voice-dock').getByText('Администратор отключил вас от голосового канала.', { exact: true })).toHaveCount(1)
})

test('mobile connected voice explains browser background recovery without redirecting to another client', async ({ page }, info) => {
  await open(page, 390)
  const currentBrowserUrl = page.url()
  const voiceDock = page.getByTestId('voice-dock')
  const notice = page.getByText('В фоне браузер может приостановить голос. После возврата соединение проверяется.', { exact: true })
  await expect(notice).toBeVisible()
  await expect(voiceDock.getByRole('link', { name: /приложение|native|open app/i })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('mobile-background-voice-notice.png') })
  await page.setViewportSize({ width: 390, height: 480 })
  await expect(notice).toBeHidden()
  await page.setViewportSize({ width: 390, height: 900 })
  await expect(notice).toBeVisible()

  await open(page, 1440)
  await expect(notice).toBeHidden()

  await open(page, 390)
  const resumeAudio = page.getByRole('button', { name: 'Возобновить звук' })
  await patch(page, { audioPlaybackBlocked: true })
  await expect(resumeAudio).toBeVisible()
  await resumeAudio.click()
  await expect(page).toHaveURL(currentBrowserUrl)
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toContain('resumeAudioPlayback')
  await patch(page, { audioPlaybackBlocked: false })
  await expect(resumeAudio).toHaveCount(0)

  await patch(page, { active: false, state: 'IDLE' })
  await expect(notice).toHaveCount(0)
})

test('connected voice room shows profile avatars on remote and self participant cards', async ({ page }, info) => {
  await open(page)
  const cards = page.getByTestId('voice-participants').getByTestId('participant-card')
  await expect(cards).toHaveCount(2)
  const avatars = cards.locator('.avatar img')
  await expect(avatars).toHaveCount(2)
  await expect(avatars.nth(0)).toHaveAttribute('src', '/api/v1/members/peer/avatar?revision=3')
  await expect(avatars.nth(1)).toHaveAttribute('src', '/api/v1/members/self/avatar?revision=2')
  await expect.poll(() => avatars.nth(0).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect.poll(() => avatars.nth(1).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await page.screenshot({ path: info.outputPath('connected-participant-avatars.png') })
})

test('connected room header uses the singular participant form when only the local user is present', async ({ page }, info) => {
  await open(page)
  const subtitle = page.locator('.voice-room .conversation-header .main-title small')
  await expect(subtitle).toHaveText('2 участника в голосовом канале')
  await patch(page, { voiceVolumeParticipants: [] })
  await expect(subtitle).toHaveText('1 участник в голосовом канале')
  await page.screenshot({ path: info.outputPath('solo-channel-header.png') })
})

test('connected voice participant cards stay in one column on wide screens', async ({ page }) => {
  await open(page, 1920)
  await patch(page, { voiceVolumeParticipants: Array.from({ length: 11 }, (_, index) => ({
    id: `peer-${index}`, accountId: `peer-${index}`, name: `Участник ${index + 1}`,
    microphoneMuted: false, speaking: false, volume: 100,
  })) })
  const grid = page.getByTestId('voice-participants')
  await expect(grid.getByTestId('participant-card')).toHaveCount(12)
  await expect.poll(() => grid.evaluate(element => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1)
})

test('a single nearby dock exposes icons, named states and keyboard actions without opening details', async ({ page }) => {
  await open(page)
  for (const scope of [page.getByTestId('voice-dock')]) {
    const mute = scope.getByRole('button', { name: 'Выключить микрофон', exact: true })
    await mute.focus(); await page.keyboard.press('Space')
    await expect(scope.getByRole('button', { name: 'Включить микрофон', exact: true })).toHaveAttribute('data-state', 'muted')
    await expect(scope.locator('[data-state=muted] svg .voice-control-slash')).toHaveCount(1)
    await scope.getByRole('button', { name: 'Включить микрофон', exact: true }).click()
    await scope.getByRole('button', { name: 'Выключить удалённый звук', exact: true }).focus(); await page.keyboard.press('Enter')
    await expect(scope.getByRole('button', { name: 'Включить удалённый звук', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(scope.getByRole('button', { name: 'Включить микрофон', exact: true })).toBeDisabled()
    await scope.getByRole('button', { name: 'Включить удалённый звук', exact: true }).click()
    await scope.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true }).click()
    await expect(scope.getByRole('button', { name: 'Запускаем демонстрацию экрана', exact: true })).toBeDisabled()
    await patch(page, { screen: 'SHARING' })
    await expect(scope.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await scope.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true }).click()
    await expect(scope.locator('[data-state=stopping]')).toBeDisabled()
    await patch(page, { screen: 'IDLE' })
  }
  await expect(page.locator('.voice-advanced')).toHaveCount(0)
  await expect(page.getByText('Микрофон и звук трансляции управляются отдельно.', { exact: true })).not.toBeVisible()
})

test('permission denial and PTT keep the existing retry and activation contract in the single control cluster', async ({ page }) => {
  await open(page)
  await patch(page, { state: 'LISTENER', denied: true })
  await expect(page.getByTestId('voice-dock').getByRole('status').filter({ hasText: 'браузер запретил' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить доступ к микрофону', exact: true })).toHaveCount(1)
  for (const retry of await page.getByRole('button', { name: 'Повторить доступ к микрофону', exact: true }).all()) await expect(retry).toBeEnabled()
  await patch(page, { mode: 'PTT' })
  await expect(page.getByRole('button', { name: 'Микрофон управляется push-to-talk', exact: true })).toHaveCount(1)
  for (const mic of await page.getByRole('button', { name: 'Микрофон управляется push-to-talk', exact: true }).all()) await expect(mic).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Повторить доступ к микрофону', exact: true })).toHaveCount(0)
})

test('reconnect remains actionable; leaving immediately removes stale streams and roster actions', async ({ page }) => {
  await open(page)
  await patch(page, { state: 'RECONNECTING' })
  await expect(page.locator('.room-wrap').getByRole('status')).toContainText('Восстанавливаем')
  await expect(page.getByTestId('voice-dock').getByRole('button', { name: 'Начать демонстрацию экрана', exact: true })).toBeDisabled()
  await expect(page.getByTestId('voice-dock').getByRole('button', { name: 'Выйти из голосового канала' })).toBeEnabled()
  await patch(page, { state: 'CONNECTED', screen: 'SHARING' })
  await expect(page.getByTestId('participant-screen-preview')).toBeVisible()
  await page.getByTestId('voice-dock').getByRole('button', { name: 'Выйти из голосового канала' }).click()
  await expect(page.locator('.participant-watch, .participant-volume, .screen-viewer')).toHaveCount(0)
  await patch(page, { active: false, state: 'IDLE', selected: 'screen-peer' })
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
  await expect(page.locator('.screen-viewer, .stream-rail, .participant-watch')).toHaveCount(0)
})

test('mobile reconnect status wraps into balanced lines at a narrow width', async ({ page }, info) => {
  await open(page, 320, 100)
  await patch(page, { state: 'RECONNECTING' })
  const status = page.getByTestId('voice-dock').getByRole('status')
  await expect(status).toHaveText('Восстанавливаем голосовое соединение')
  const lineWidths = await status.evaluate(element => {
    const textNode = element.firstChild!
    const text = textNode.textContent ?? ''
    const lines = new Map<number, { left: number; right: number }>()
    for (const match of text.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(textNode, match.index!)
      range.setEnd(textNode, match.index! + match[0].length)
      const rect = range.getBoundingClientRect()
      const top = Math.round(rect.top)
      const line = lines.get(top) ?? { left: rect.left, right: rect.right }
      line.left = Math.min(line.left, rect.left)
      line.right = Math.max(line.right, rect.right)
      lines.set(top, line)
    }
    return [...lines.values()].map(line => line.right - line.left)
  })
  expect(lineWidths).toHaveLength(2)
  expect(Math.min(...lineWidths) / Math.max(...lineWidths)).toBeGreaterThan(0.7)
  await page.screenshot({ path: info.outputPath('mobile-reconnecting-status-balanced.png'), fullPage: true })
})

test('leaving removes the members rail and an already open voice participant popover', async ({ page }) => {
  await open(page)
  await page.goto('/tests/voice_interface/fixture.html?members')
  await page.locator('.members-voice-roster').getByRole('button', { name: /Профиль: Тестовый участник/ }).click()
  await expect(page.getByTestId('member-popover')).toBeVisible()
  await patch(page, { state: 'LEAVING' })
  await expect(page.locator('.members-voice-roster')).toHaveCount(0)
  await expect(page.getByTestId('member-popover')).toHaveCount(0)
})

const voiceStates = [
  { name: 'connected', value: {} },
  { name: 'muted', value: { muted: true } },
  { name: 'deafened', value: { deafened: true } },
  { name: 'denied', value: { deafened: false, denied: true, state: 'LISTENER' } },
  { name: 'reconnecting', value: { state: 'RECONNECTING' } },
  { name: 'starting', value: { screen: 'STARTING' } },
  { name: 'sharing', value: { screen: 'SHARING' } },
  { name: 'stopping', value: { screen: 'STOPPING' } },
  { name: 'leaving', value: { state: 'LEAVING', screen: 'SHARING' } },
  { name: 'prejoin', value: { active: false, state: 'IDLE' } },
  { name: 'joining', value: { active: false, state: 'JOINING' } },
] as const

async function expectVoiceStateFits(page: Page, width: number, name: string) {
  const target = page.locator('.room-wrap, .voice-nearby')
  for (const button of await target.getByRole('button').all()) if (await button.isVisible()) {
    const rect = await button.boundingBox()
    expect(rect!.x).toBeGreaterThanOrEqual(0)
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width + 1)
    expect(rect!.height, name + ' ' + await button.evaluate(el => el.outerHTML.slice(0, 155))).toBeGreaterThanOrEqual(40)
  }
  if (!await page.evaluate(() => Boolean((window as any).axe))) {
    await page.addScriptTag({ content: axe.source })
  }
  const violations = await page.evaluate(async () => (await (window as any).axe.run('#app', { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa'] } })).violations)
  expect(violations, name).toEqual([])
}

const mainVoiceViewport = ux2026FunctionalViewports[3]
test(`all voice states stay accessible at ${mainVoiceViewport.width}x${mainVoiceViewport.height}`, async ({ page }, info) => {
  await open(page, mainVoiceViewport.width, 100, '', mainVoiceViewport.height)
  for (const { name, value } of voiceStates) {
    await patch(page, { state: 'CONNECTED', active: true, muted: false, deafened: false, denied: false, screen: 'IDLE', ...value })
    await expectVoiceStateFits(page, mainVoiceViewport.width, name)
    await page.screenshot({ path: info.outputPath(`${name}-desktop.png`), fullPage: true })
  }
})

for (const scale of [100, 200]) test(`joining 320x640 at ${scale}% keeps keyboard access through connection`, async ({ page }, info) => {
  await open(page, 320, scale, '', 640)
  for (const state of ['JOINING', 'CONNECTED']) {
    await patch(page, { active: state === 'CONNECTED', state })
    const label = `${state.toLowerCase()}-320x640-${scale}`
    await expectVoiceStateFits(page, 320, label)
    await checkMinimumVoiceKeyboard(page, state, scale)
    await page.screenshot({ path: info.outputPath(`${label}.png`) })
  }
})

const responsiveVoiceCases = [
  // The keyboard regression above also exercises joining at 320x640 with 200% text.
  { viewport: ux2026RequiredViewports[0], scale: 100, states: ['connected', 'denied', 'reconnecting', 'sharing', 'joining', 'stopping'] },
  { viewport: ux2026RequiredViewports[1], scale: 200, states: ['connected', 'sharing', 'leaving'] },
  { viewport: ux2026RequiredViewports[2], scale: 200, states: ['connected', 'joining'] },
  { viewport: ux2026RequiredViewports[3], scale: 200, states: ['connected', 'starting', 'stopping'] },
  { viewport: ux2026RequiredViewports[4], scale: 200, states: ['connected', 'denied'] },
  { viewport: ux2026RequiredViewports[5], scale: 100, states: ['connected', 'reconnecting'] },
  ...ux2026BreakpointViewports.map(viewport => ({ viewport, scale: 100, states: ['connected', 'sharing'] })),
] as const
test('critical voice states stay usable at responsive and breakpoint samples', async ({ page }, info) => {
  test.setTimeout(90_000)
  for (const { viewport, scale, states } of responsiveVoiceCases) {
    await open(page, viewport.width, scale, '', viewport.height)
    for (const name of states) {
      const stateCase = voiceStates.find(candidate => candidate.name === name)!
      await patch(page, { state: 'CONNECTED', active: true, muted: false, deafened: false, denied: false, screen: 'IDLE', ...stateCase.value })
      if (viewport.width >= 721 && scale === 200 && name === 'connected') {
        const header = await page.locator('.voice-room .conversation-header').boundingBox()
        const title = await page.locator('.voice-room .conversation-header .main-title').boundingBox()
        expect(title!.y, 'the enlarged title must remain inside the voice header').toBeGreaterThanOrEqual(header!.y)
        expect(title!.y + title!.height, 'the enlarged subtitle must remain inside the voice header').toBeLessThanOrEqual(header!.y + header!.height)
      }
      await expectVoiceStateFits(page, viewport.width, `${viewport.width}x${viewport.height} ${name}`)
      if (viewport.width === 320 && name === 'denied') {
        await page.screenshot({ path: info.outputPath(`denied-${viewport.width}x${viewport.height}-${scale}.png`), fullPage: true })
      }
    }
  }
})

for (const scale of [100, 200]) test(`mobile conversation exposes all four actions with navigation closed, text ${scale}%`, async ({ page }, info) => {
  await open(page, 320, scale)
  await page.goto(`/tests/voice_interface/fixture.html?closed&scale=${scale}`)
  const dock = page.getByTestId('voice-dock')
  await page.getByTestId('voice-nearby-toggle').click()
  const buttons = dock.locator('.voice-actions button')
  await expect(buttons).toHaveCount(4)
  for (const button of await buttons.all()) {
    await expect(button).toBeVisible()
    const rect = await button.boundingBox()
    expect(rect!.width).toBeGreaterThanOrEqual(44); expect(rect!.height).toBeGreaterThanOrEqual(44)
  }
  await dock.getByRole('button', { name: 'Выключить удалённый звук', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(dock.getByRole('button', { name: 'Включить удалённый звук', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: info.outputPath('closed-deafened.png'), fullPage: true })
})

test('mobile mute stays visibly filled without a red border and enlarged denied notice remains visible', async ({ page }, info) => {
  await open(page, 320, 200)
  await patch(page, { muted: true })
  const mic = page.getByTestId('voice-dock').locator('[data-state=muted]')
  expect(await mic.evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgb(185, 28, 28)')
  expect(await mic.evaluate(button => getComputedStyle(button).borderWidth)).toBe('0px')
  await page.screenshot({ path: info.outputPath('mobile-muted-dock-no-red-border.png'), fullPage: true })
  await patch(page, { denied: true, state: 'LISTENER' })
  const subtitle = await page.locator('.voice-dock-subtitle').boundingBox()
  const notice = await page.locator('.voice-dock-mic-notice').boundingBox()
  expect(notice!.y).toBeGreaterThanOrEqual(subtitle!.y + subtitle!.height)
})


test('a pending active join never claims to be connected and blocks microphone actions', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { state: 'JOINING', active: true })
  await expect(page.locator('.room-wrap').getByRole('status')).toHaveText('Подключаемся…')
  await expect(page.getByTestId('voice-dock').getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeDisabled()
  await page.screenshot({ path: info.outputPath('pending-active-join.png') })
  await patch(page, { state: 'CONNECTED', deafenChanging: true })
  await expect(page.getByTestId('voice-dock').getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeDisabled()
  const pending = page.getByTestId('voice-dock').getByRole('button', { name: 'Выключить удалённый звук', exact: true })
  await expect(pending).toBeDisabled()
  await expect(pending).toHaveAttribute('aria-busy', 'true')
})

test('unsupported capture explains itself only when requested while voice and leave stay usable', async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined }) })
  await open(page, 390)
  const room = page.locator('.room-wrap')
  const dock = page.getByTestId('voice-dock')
  await expect(room.getByRole('status').filter({ hasText: 'нельзя начать трансляцию' })).toHaveCount(0)
  await expect(room.locator('.voice-room-controls')).toBeHidden()
  expect(await room.evaluate(element => Number.parseFloat(getComputedStyle(element).paddingTop))).toBeLessThanOrEqual(24)
  await expect(page.locator('.voice-nearby .voice-dock.mobile-visible')).toBeVisible()
  const share = dock.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true })
  await expect(share).toBeEnabled()
  await expect(dock.getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeEnabled()
  await expect(dock.getByRole('button', { name: 'Выйти из голосового канала' })).toBeEnabled()
  await share.click()
  await expect(dock.locator('.voice-capture-unavailable')).toHaveText('Этот браузер не поддерживает показ экрана. Используйте браузер на ПК с доступным захватом экрана.')
  await page.screenshot({ path: info.outputPath('capture-unavailable.png') })
})

test('Android screen-capture alert appears after tapping the mobile dock action', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/152.0 Mobile Safari/537.36',
    })
  })
  await open(page, 393)
  await patch(page, { state: 'LISTENER' })
  const room = page.locator('.room-wrap')
  const dock = page.getByTestId('voice-dock')
  await expect(room.getByRole('status').filter({ hasText: 'нельзя начать трансляцию' })).toHaveCount(0)
  await expect(room.locator('.voice-room-controls')).toBeHidden()
  expect(await room.evaluate(element => Number.parseFloat(getComputedStyle(element).paddingTop))).toBeLessThanOrEqual(24)
  await expect(page.locator('.voice-nearby .voice-dock.mobile-visible')).toBeVisible()
  const share = dock.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true })
  await expect(share).toBeEnabled()
  await expect(dock.locator('.voice-capture-unavailable')).toHaveCount(0)
  await expect(dock.getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeEnabled()
  await expect(dock.getByRole('button', { name: 'Выйти из голосового канала' })).toBeEnabled()
  await share.click()
  const notice = dock.locator('.voice-capture-unavailable')
  await expect(notice).toHaveText('В браузере Android нельзя начать трансляцию экрана. Откройте приложение BOOHTACORD.')
  await expect(notice).toHaveClass(/voice-capture-unavailable/)
  expect(await notice.evaluate(element => getComputedStyle(element).display)).toBe('flex')
  await page.mouse.move(1, 1)
  await page.screenshot({ path: info.outputPath('android-capture-unavailable.png') })
  await dock.getByRole('button', { name: 'Выйти из голосового канала', exact: true }).click()
  await expect(notice).toHaveCount(0)
})

for (const width of [320, 390]) test(`screen-sharing participant cards can scroll above the fixed voice dock at ${width}px / 200% text`, async ({ page }) => {
  await open(page, width, 200)
  await patch(page, { state: 'CONNECTED', active: true, screen: 'SHARING' })
  const room = page.getByTestId('voice-participants')
  const lastParticipant = room.locator('.participant').last()
  const dock = page.locator('.voice-nearby .voice-dock.mobile-visible')
  await expect(lastParticipant).toBeVisible()
  await room.evaluate(element => { element.scrollTop = element.scrollHeight })
  const [participantBox, dockBox, roomBox] = await Promise.all([lastParticipant.boundingBox(), dock.boundingBox(), room.boundingBox()])
  expect(participantBox).not.toBeNull()
  expect(dockBox).not.toBeNull()
  expect(roomBox).not.toBeNull()
  expect(participantBox!.y + participantBox!.height).toBeLessThanOrEqual(Math.min(dockBox!.y, roomBox!.y + roomBox!.height) + 1)
})

test('failed connection keeps the failure and explicit retry actions visible', async ({ page }, info) => {
  await open(page, 390)
  await patch(page, { state: 'ERROR', active: false, error: 'Не удалось подключиться. Проверьте связь и повторите вход.' })
  await expect(page.locator('.voice-prejoin').getByRole('alert')).toContainText('Проверьте связь')
  const retry = page.getByRole('button', { name: 'Войти', exact: true })
  await expect(retry).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Без микрофона', exact: true })).toBeEnabled()
  await page.screenshot({ path: info.outputPath('join-failed.png') })
  await retry.focus(); await page.keyboard.press('Enter')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['join'])
})

test('touch PTT dock transmits only while pressed and releases on cancellation or unmount', async ({ page }) => {
  await open(page, 390, 100, 'touchPtt=1&mode=PTT')
  const ptt = page.getByTestId('voice-dock').locator('.voice-ptt-button')
  await expect(ptt).toBeVisible()
  await expect(ptt).toBeEnabled()
  await expect(ptt).toHaveAttribute('aria-label', 'Удерживайте микрофон, чтобы говорить')
  await ptt.dispatchEvent('pointerdown', { pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 })
  await expect(ptt).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press'])
  await ptt.dispatchEvent('pointerup', { pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0 })
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press', 'ptt:release'])

  await ptt.dispatchEvent('pointerdown', { pointerId: 10, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 })
  await expect(ptt).toHaveAttribute('aria-pressed', 'true')
  await ptt.dispatchEvent('pointercancel', { pointerId: 10, pointerType: 'touch', isPrimary: true, button: 0, buttons: 0 })
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press', 'ptt:release', 'ptt:press', 'ptt:release'])

  await ptt.dispatchEvent('pointerdown', { pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 })
  await patch(page, { mode: 'VAD' })
  await expect(page.getByTestId('voice-dock').locator('.voice-ptt-button')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press', 'ptt:release', 'ptt:press', 'ptt:release', 'ptt:press', 'ptt:release'])
})

test('PTT is visibly ready and can be held in the dock below participants', async ({ page }) => {
  await open(page, 390, 100, 'touchPtt=1&mode=PTT&participants=1')
  await expect(page.getByTestId('voice-participants')).toBeVisible()
  await expect(page.getByText('Удерживайте кнопку микрофона, чтобы говорить.', { exact: true })).toBeVisible()

  const ptt = page.getByTestId('voice-dock').getByTestId('touch-ptt-button')
  await expect(ptt).toBeVisible()
  await expect(ptt).toBeEnabled()
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  const colors = await ptt.evaluate(element => {
    const sample = document.createElement('span')
    sample.style.color = 'var(--gc-danger-solid)'
    document.body.append(sample)
    const danger = getComputedStyle(sample).color
    sample.remove()
    return { idle: getComputedStyle(element).backgroundColor, danger }
  })
  expect(colors.idle).toBe(colors.danger)

  const box = await ptt.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  await expect(ptt).toHaveAttribute('aria-pressed', 'true')
  const heldBackground = await ptt.evaluate(element => getComputedStyle(element).backgroundColor)
  expect(heldBackground).not.toBe(colors.danger)
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press'])

  await page.mouse.up()
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press', 'ptt:release'])
})

test('Android touch browsers show on-screen PTT without a keyboard binding', async ({ browser }, info) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
  })
  const page = await context.newPage()
  await open(page, 390, 100, 'mode=PTT&participants=1')
  await expect(page.getByTestId('voice-participants')).toBeVisible()
  await expect(page.getByTestId('voice-dock').getByTestId('touch-ptt-button')).toBeVisible()
  const ptt = page.getByTestId('voice-dock').getByTestId('touch-ptt-button')
  await expect(ptt).toBeEnabled()
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Удерживайте кнопку микрофона, чтобы говорить.', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('android-touch-ptt-ready-390x900.png') })
  const readyColor = await ptt.evaluate(element => getComputedStyle(element).backgroundColor)
  const dangerColor = await ptt.evaluate(() => {
    const expected = document.createElement('span')
    expected.style.color = 'var(--gc-danger-solid)'
    document.body.append(expected)
    const color = getComputedStyle(expected).color
    expected.remove()
    return color
  })
  expect(readyColor).toBe(dangerColor)
  const box = await ptt.boundingBox()
  expect(box).not.toBeNull()
  const touchscreen = await context.newCDPSession(page)
  await touchscreen.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2, id: 19 }],
  })
  await expect(ptt).toHaveAttribute('aria-pressed', 'true')
  const heldColor = await ptt.evaluate(element => getComputedStyle(element).backgroundColor)
  expect(heldColor).not.toBe(dangerColor)
  await page.screenshot({ path: info.outputPath('android-touch-ptt-held-390x900.png') })
  await touchscreen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(ptt).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => (window as any).__voiceFixture.events)).toEqual(['ptt:press', 'ptt:release'])
  await touchscreen.detach()
  await context.close()
})
