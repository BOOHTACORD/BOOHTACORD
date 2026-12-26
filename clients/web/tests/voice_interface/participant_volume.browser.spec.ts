import { expect, test, type Page } from '@playwright/test'

const NOTE = 'Изменяется только то, как этот человек слышен текущему пользователю на данном устройстве. Это не выключает микрофон собеседника и не отключает его от комнаты.'
const STORAGE_WARNING = 'Настройки громкости недоступны; изменения действуют до выхода.'
const NO_ACCOUNT_REASON = 'У участника нет учётной записи — громкость недоступна'
interface QaGainEvent { id: string; percent: number }

async function open(page: Page, width = 1440, scale = 100, height = 900) {
  await page.setViewportSize({ width, height })
  await page.route('**/api/**', route => route.request().url().includes('/avatar')
    ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/></svg>' })
    : route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  await page.goto(`/tests/voice_interface/fixture.html?scale=${scale}`)
  const trigger = page.getByTestId('voice-nearby-toggle')
  if (await trigger.isVisible()) await trigger.click()
  await expect(page.getByTestId('voice-participants')).toBeVisible()
}
function peerCard(page: Page) {
  return page.locator('.participant', { hasText: 'Тестовый участник' })
}
async function openPeerMenu(page: Page) {
  const card = peerCard(page)
  await card.hover()
  // <summary> carries no implicit button role; the disclosure contract is the aria-labelled trigger.
  await card.locator('summary[aria-label="Настройки громкости Тестовый участник"]').click()
  const controls = card.locator('.participant-volume-controls')
  await expect(controls).toBeVisible()
  return controls
}
// Drives the native range pipeline the component listens to (@input), the same path a precise
// pointer position takes; the keyboard test below uses real key presses instead.
async function setSlider(controls: any, value: string) {
  await controls.getByRole('slider').evaluate((element, next) => {
    element.value = next
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}
async function gainEvents(page: Page): Promise<QaGainEvent[]> {
  return page.evaluate(() => (window as unknown as { __voiceFixture: { gainEvents: QaGainEvent[] } }).__voiceFixture.gainEvents)
}

test('the card volume family applies exact local gain through the real callback', async ({ page }, info) => {
  await open(page)
  await page.screenshot({ path: info.outputPath('card-volume-before.png') })
  const controls = await openPeerMenu(page)
  await expect(controls.locator(':scope > span')).toHaveText('Громкость')
  const slider = controls.getByRole('slider', { name: 'Громкость участника Тестовый участник' })
  await expect(slider).toHaveValue('100')
  await expect(slider).toHaveAttribute('min', '0')
  await expect(slider).toHaveAttribute('max', '200')
  await expect(slider).toHaveAttribute('step', '1')
  await expect(controls.locator('output')).toHaveText('100%')
  await expect(controls.getByRole('button', { name: 'Приглушить для меня' })).toBeEnabled()
  await expect(controls.getByRole('button', { name: 'Сбросить 100%' })).toBeEnabled()
  await expect(controls.locator('.participant-volume-note')).toHaveText(NOTE)
  await setSlider(controls, '135')
  await expect(slider).toHaveValue('135')
  await expect(controls.locator('output')).toHaveText('135%')
  await expect(slider).toHaveAttribute('aria-valuetext', '135 процентов')
  expect((await gainEvents(page)).filter(event => event.percent === 135)).toEqual([{ id: 'peer', percent: 135 }])
  await expect(page.locator('.participant-volume[open]')).toHaveCount(1)
  const box = await controls.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
  await page.screenshot({ path: info.outputPath('card-volume-135.png') })
})

test('mute and restore ride the guarded row and persist per account', async ({ page }, info) => {
  await open(page)
  const controls = await openPeerMenu(page)
  await setSlider(controls, '135')
  await controls.getByRole('button', { name: 'Приглушить для меня' }).click()
  await expect(controls.locator('output')).toHaveText('0%')
  await expect(controls.getByRole('button', { name: 'Вернуть звук' })).toBeVisible()
  await expect(controls.getByRole('button', { name: 'Приглушить для меня' })).toHaveCount(0)
  expect((await gainEvents(page)).at(-1)).toEqual({ id: 'peer', percent: 0 })
  await page.screenshot({ path: info.outputPath('card-volume-muted.png') })
  await controls.getByRole('button', { name: 'Вернуть звук' }).click()
  await expect(controls.locator('output')).toHaveText('135%')
  expect((await gainEvents(page)).at(-1)).toEqual({ id: 'peer', percent: 135 })
  await page.evaluate(() => (window as unknown as { __voiceFixture: { flushVolumes: () => void } }).__voiceFixture.flushVolumes())
  const stored = await page.evaluate(() => {
    const value = (window as unknown as { __voiceFixture: { storedVolumes: Map<string, string> } }).__voiceFixture.storedVolumes.get('voice-volume:v2:self')
    return value ? JSON.parse(value) : null
  })
  expect(stored).toMatchObject({ version: 2, volumes: { peer: { participant: 135, lastNonZero: 135 } } })
  await page.screenshot({ path: info.outputPath('card-volume-restored.png') })
})

test('a real storage failure raises the existing persistent warning while changes still apply', async ({ page }, info) => {
  await open(page)
  const controls = await openPeerMenu(page)
  await page.evaluate(() => (window as unknown as { __voiceFixture: { failStorage: (value: boolean) => void } }).__voiceFixture.failStorage(true))
  await setSlider(controls, '75')
  await page.evaluate(() => (window as unknown as { __voiceFixture: { flushVolumes: () => void } }).__voiceFixture.flushVolumes())
  const warning = page.locator('.participant-grid-message[role="status"]')
  await expect(warning).toHaveText(STORAGE_WARNING)
  await expect(controls.locator('output')).toHaveText('75%')
  await expect(controls.getByRole('slider')).toHaveValue('75')
  await page.screenshot({ path: info.outputPath('card-volume-warning.png') })
  await page.evaluate(() => (window as unknown as { __voiceFixture: { failStorage: (value: boolean) => void } }).__voiceFixture.failStorage(false))
  await setSlider(controls, '90')
  await page.evaluate(() => (window as unknown as { __voiceFixture: { flushVolumes: () => void } }).__voiceFixture.flushVolumes())
  await expect(warning).toHaveCount(0)
  await expect(controls.locator('output')).toHaveText('90%')
})

test('a card without an account keeps the family disabled with the explanation', async ({ page }, info) => {
  await open(page)
  await page.evaluate(() => (window as unknown as { __voiceFixture: { patch: (value: Record<string, unknown>) => void } }).__voiceFixture.patch({
    voiceVolumeParticipants: [{ id: 'anon', name: 'Без учётной записи', microphoneMuted: false, speaking: false, volume: 100 }],
  }))
  const card = page.locator('.participant', { hasText: 'Без учётной записи' })
  await card.hover()
  await card.locator('summary[aria-label="Настройки громкости Без учётной записи"]').click()
  const controls = card.locator('.participant-volume-controls')
  await expect(controls).toBeVisible()
  await expect(controls.getByRole('slider')).toBeDisabled()
  await expect(controls.getByRole('button', { name: 'Приглушить для меня' })).toBeDisabled()
  await expect(controls.getByRole('button', { name: 'Сбросить 100%' })).toBeDisabled()
  await expect(controls.locator('p.participant-volume-reason[role="status"]')).toHaveText(NO_ACCOUNT_REASON)
  expect((await gainEvents(page)).at(-1)).toEqual({ id: 'anon', percent: 100 })
  await page.screenshot({ path: info.outputPath('card-volume-no-account.png') })
})

test('keyboard at 200% root text covers Home, End, arrows and button activation', async ({ page }, info) => {
  await open(page, 1440, 200)
  const controls = await openPeerMenu(page)
  const slider = controls.getByRole('slider')
  await slider.focus()
  await page.keyboard.press('Home')
  await expect(slider).toHaveValue('0')
  await expect(controls.locator('output')).toHaveText('0%')
  await expect(controls.getByRole('button', { name: 'Вернуть звук' })).toBeVisible()
  await page.keyboard.press('End')
  await expect(slider).toHaveValue('200')
  await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveValue('199')
  await expect(controls.locator('output')).toHaveText('199%')
  await page.keyboard.press('Tab')
  const mute = controls.getByRole('button', { name: 'Приглушить для меня' })
  await expect(mute).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slider).toHaveValue('0')
  await page.keyboard.press('Tab')
  const reset = controls.getByRole('button', { name: 'Сбросить 100%' })
  await expect(reset).toBeFocused()
  await page.keyboard.press('Space')
  await expect(slider).toHaveValue('100')
  await expect(controls.locator('output')).toHaveText('100%')
  const box = await controls.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
  await page.screenshot({ path: info.outputPath('card-volume-keyboard-root200.png') })
})

test('the narrow layout keeps the family visible, stacked and unclipped', async ({ page }, info) => {
  await open(page, 390)
  const controls = await openPeerMenu(page)
  const slider = controls.getByRole('slider')
  await expect(slider).toBeVisible()
  const mute = controls.getByRole('button', { name: 'Приглушить для меня' })
  const reset = controls.getByRole('button', { name: 'Сбросить 100%' })
  await expect(mute).toBeVisible()
  await expect(reset).toBeVisible()
  await expect(controls.locator('.participant-volume-note')).toBeVisible()
  const boxes = await Promise.all([mute.boundingBox(), reset.boundingBox(), controls.boundingBox()])
  for (const box of boxes.slice(0, 2)) expect(box!.height).toBeGreaterThanOrEqual(40)
  expect(boxes[0]!.y + boxes[0]!.height).toBeLessThanOrEqual(boxes[1]!.y)
  expect(boxes[2]!.x).toBeGreaterThanOrEqual(0)
  expect(boxes[2]!.x + boxes[2]!.width).toBeLessThanOrEqual(390)
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveValue('101')
  await page.screenshot({ path: info.outputPath('card-volume-narrow-390.png') })
})

async function retainOpenSlider(page: Page): Promise<void> {
  await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('.participant-volume[open] input[type="range"]')!
    ;(window as unknown as { __qaRetainedSlider?: HTMLInputElement }).__qaRetainedSlider = slider
  })
}
async function dispatchRetainedSlider(page: Page, value: string): Promise<void> {
  await page.evaluate((next: string) => {
    const slider = (window as unknown as { __qaRetainedSlider: HTMLInputElement }).__qaRetainedSlider
    slider.value = next
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}
async function flushAndReadStored(page: Page, key: string): Promise<string | undefined> {
  await page.evaluate(() => (window as unknown as { __voiceFixture: { flushVolumes: () => void } }).__voiceFixture.flushVolumes())
  return page.evaluate((storedKey: string) => (window as unknown as { __voiceFixture: { storedVolumes: Map<string, string> } }).__voiceFixture.storedVolumes.get(storedKey), key)
}

test('a recycled session remounts the tile and the retained old-row callback writes nothing', async ({ page }) => {
  await open(page)
  await openPeerMenu(page)
  await retainOpenSlider(page)
  await page.evaluate(() => (window as unknown as { __voiceFixture: { patch: (value: Record<string, unknown>) => void } }).__voiceFixture.patch({
    voiceVolumeParticipants: [{ id: 'peer', accountId: 'peer-2', name: 'Другой участник', microphoneMuted: false, speaking: false, volume: 100 }],
  }))
  // The identity changed under the same session id: the tile remounts and the stale expanded controls do not survive.
  await expect(page.locator('.participant-volume[open]')).toHaveCount(0)
  await dispatchRetainedSlider(page, '135')
  expect((await gainEvents(page)).filter(event => event.percent === 135)).toEqual([])
  expect(await flushAndReadStored(page, 'voice-volume:v2:self')).toBeUndefined()
})

test('a viewer switch retires the rendered popup and the retained old-epoch callback writes nothing', async ({ page }) => {
  await open(page)
  await openPeerMenu(page)
  await retainOpenSlider(page)
  await page.evaluate(async () => {
    await (window as unknown as { __voiceFixture: { switchViewer: (accountId: string) => Promise<void> } }).__voiceFixture.switchViewer('other')
  })
  // The roster was rebuilt under a new owner epoch, so the previously rendered popup is gone.
  await expect(page.locator('.participant-volume[open]')).toHaveCount(0)
  await dispatchRetainedSlider(page, '160')
  expect((await gainEvents(page)).filter(event => event.percent === 160)).toEqual([])
  expect(await flushAndReadStored(page, 'voice-volume:v2:other')).toBeUndefined()
  // A freshly rendered target under the new viewer is admitted.
  const freshControls = await openPeerMenu(page)
  await setSlider(freshControls, '160')
  expect((await gainEvents(page)).filter(event => event.percent === 160)).toEqual([{ id: 'peer', percent: 160 }])
})

test('the open popup stays a user-reachable scrollport with the complete note inside the card', async ({ page }, info) => {
  for (const [width, height, scale, tag] of [[390, 844, 100, 'narrow-390'], [1008, 800, 200, 'root200-1008'], [1440, 900, 200, 'root200-1440']] as const) {
    await open(page, width, scale, height)
    await openPeerMenu(page)
    const geometry = await page.evaluate(() => {
      const popup = document.querySelector<HTMLElement>('.participant-volume[open] .participant-volume-controls')!
      const card = popup.closest<HTMLElement>('.participant')!
      const note = popup.querySelector<HTMLElement>('.participant-volume-note')!
      const scrollable = card.scrollHeight > card.clientHeight
      // Reachability is measured where the user can actually scroll to: the note may be taller
      // than the card at root200, so its center is scrolled into view inside the card scrollport
      // and hit-tested there instead of assuming the whole note box fits at once.
      note.scrollIntoView({ block: 'center', inline: 'nearest' })
      const noteBox = note.getBoundingClientRect()
      const cardBox = card.getBoundingClientRect()
      const popupBox = popup.getBoundingClientRect()
      const noteCenterX = noteBox.left + noteBox.width / 2
      const noteCenterY = noteBox.top + noteBox.height / 2
      const noteHit = document.elementFromPoint(noteCenterX, noteCenterY)
      const resetButton = popup.querySelector<HTMLElement>('.participant-volume-actions button:last-child')!
      resetButton.focus()
      const focusBox = resetButton.getBoundingClientRect()
      const focusHit = document.elementFromPoint(focusBox.left + focusBox.width / 2, focusBox.top + focusBox.height / 2)
      return {
        overflowY: getComputedStyle(card).overflowY,
        scrollable,
        noteHit: note.contains(noteHit),
        noteCenterInsideCard: noteCenterX >= cardBox.left && noteCenterX <= cardBox.right && noteCenterY >= cardBox.top && noteCenterY <= cardBox.bottom,
        popupInsideViewport: popupBox.left >= 0 && popupBox.right <= innerWidth,
        focusHit: resetButton.contains(focusHit),
      }
    })
    expect(geometry.overflowY).toBe('auto')
    expect(geometry.scrollable).toBe(true)
    expect(geometry.noteHit).toBe(true)
    expect(geometry.noteCenterInsideCard).toBe(true)
    expect(geometry.popupInsideViewport).toBe(true)
    expect(geometry.focusHit).toBe(true)
    await page.screenshot({ path: info.outputPath(`card-volume-reachable-${tag}.png`) })
  }
})

test('the disabled account-less reason stays reachable inside the card at 390', async ({ page }) => {
  await open(page, 390, 100, 844)
  await page.evaluate(() => (window as unknown as { __voiceFixture: { patch: (value: Record<string, unknown>) => void } }).__voiceFixture.patch({
    voiceVolumeParticipants: [{ id: 'anon', name: 'Без учётной записи', microphoneMuted: false, speaking: false, volume: 100 }],
  }))
  const card = page.locator('.participant', { hasText: 'Без учётной записи' })
  await card.hover()
  await card.locator('summary[aria-label="Настройки громкости Без учётной записи"]').click()
  const reachable = await page.evaluate(() => {
    const reason = document.querySelector<HTMLElement>('.participant-volume[open] .participant-volume-reason')!
    const card = reason.closest<HTMLElement>('.participant')!
    card.scrollTop = card.scrollHeight
    const box = reason.getBoundingClientRect()
    const cardBox = card.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return { overflowY: getComputedStyle(card).overflowY, hit: reason.contains(hit), inside: box.top >= cardBox.top && box.bottom <= cardBox.bottom + 1 }
  })
  expect(reachable.overflowY).toBe('auto')
  expect(reachable.hit).toBe(true)
  expect(reachable.inside).toBe(true)
})