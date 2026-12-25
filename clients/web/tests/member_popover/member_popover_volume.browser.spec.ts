import { expect, test, type Page } from '@playwright/test'

const NOTE = 'Изменяется только то, как этот человек слышен текущему пользователю на данном устройстве. Это не выключает микрофон собеседника и не отключает его от комнаты.'
const DEPARTED_REASON = 'Участник вышел из голосового канала — настройка недоступна'
interface QaVolumeEvent { action: 'set' | 'restore' | 'reset'; sessionId: string; volume: number }
interface QaRosterRow { id: string; accountId: string; volume: number }

async function openProfile(page: Page, name = 'owner') {
  await page.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) }).click()
  await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
}
function family(page: Page) {
  return page.getByTestId('member-popover').locator('.participant-volume-controls')
}
function sliderOf(page: Page) {
  return page.getByTestId('member-popover').getByRole('slider', { name: 'Громкость участника owner' })
}
function outputOf(page: Page) {
  return page.getByTestId('member-popover').locator('output')
}
// Drives the native range pipeline the component listens to (@input), the same path a precise
// pointer position takes; keyboard tests below use real key presses instead.
async function setSlider(page: Page, value: string) {
  await sliderOf(page).evaluate((element, next) => {
    element.value = next
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}
async function volumeEvents(page: Page): Promise<QaVolumeEvent[]> {
  return page.evaluate(() => (window as unknown as { __qaVolumeEvents?: QaVolumeEvent[] }).__qaVolumeEvents ?? [])
}
async function roster(page: Page): Promise<QaRosterRow[]> {
  return page.evaluate(() => (window as unknown as { __qaRoster?: () => QaRosterRow[] }).__qaRoster!())
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1235 })
  await page.route('**/members/qa-*', async (route) => {
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.goto('/tests/member_popover/fixture.html')
})

test('the profile volume family sets 135 locally, announces it and survives reopening', async ({ page }, info) => {
  await openProfile(page)
  const slider = sliderOf(page)
  await expect(slider).toHaveValue('100')
  await expect(slider).toHaveAttribute('min', '0')
  await expect(slider).toHaveAttribute('max', '200')
  await expect(slider).toHaveAttribute('step', '1')
  await expect(family(page).locator(':scope > span')).toHaveText('Громкость участника')
  await expect(outputOf(page)).toHaveText('100%')
  await expect(family(page).locator('.participant-volume-note')).toHaveText(NOTE)
  await setSlider(page, '135')
  await expect(slider).toHaveValue('135')
  await expect(slider).toHaveAttribute('aria-valuetext', '135 процентов')
  await expect(outputOf(page)).toHaveText('135%')
  await expect(page.getByTestId('member-popover')).toBeVisible()
  await page.screenshot({ path: info.outputPath('popover-volume-135.png') })
  expect(await volumeEvents(page)).toEqual([{ action: 'set', sessionId: 'qa-session-owner', volume: 135 }])
  await page.keyboard.press('Escape')
  await openProfile(page)
  await expect(sliderOf(page)).toHaveValue('135')
  await expect(outputOf(page)).toHaveText('135%')
})

test('mute swaps the explicit label and restore returns the remembered value', async ({ page }, info) => {
  await openProfile(page)
  const mute = page.getByTestId('member-popover').getByRole('button', { name: 'Приглушить для меня' })
  await setSlider(page, '135')
  await mute.click()
  await expect(sliderOf(page)).toHaveValue('0')
  await expect(outputOf(page)).toHaveText('0%')
  await expect(sliderOf(page)).toHaveAttribute('aria-valuetext', '0 процентов')
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Вернуть звук' })).toBeVisible()
  await expect(mute).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('popover-volume-muted.png') })
  await page.getByTestId('member-popover').getByRole('button', { name: 'Вернуть звук' }).click()
  await expect(sliderOf(page)).toHaveValue('135')
  await expect(outputOf(page)).toHaveText('135%')
  await page.screenshot({ path: info.outputPath('popover-volume-restored.png') })
  expect(await volumeEvents(page)).toEqual([
    { action: 'set', sessionId: 'qa-session-owner', volume: 135 },
    { action: 'set', sessionId: 'qa-session-owner', volume: 0 },
    { action: 'restore', sessionId: 'qa-session-owner', volume: 135 },
  ])
})

test('reset returns 100 and the family carries no destructive or remote control', async ({ page }) => {
  await openProfile(page)
  await setSlider(page, '135')
  await page.getByTestId('member-popover').getByRole('button', { name: 'Сбросить 100%' }).click()
  await expect(sliderOf(page)).toHaveValue('100')
  await expect(outputOf(page)).toHaveText('100%')
  await expect(family(page).getByRole('slider')).toHaveCount(1)
  await expect(family(page).getByRole('button')).toHaveCount(2)
  await expect(family(page).getByRole('button', { name: /Отключить|Удалить|кик/i })).toHaveCount(0)
  await expect(family(page).getByRole('link')).toHaveCount(0)
  expect(await volumeEvents(page)).toEqual([
    { action: 'set', sessionId: 'qa-session-owner', volume: 135 },
    { action: 'reset', sessionId: 'qa-session-owner', volume: 100 },
  ])
})

test('a departed voice participant keeps the family disabled with a visible explanation', async ({ page }, info) => {
  await openProfile(page)
  await expect(sliderOf(page)).toBeEnabled()
  await page.evaluate(() => (window as unknown as { __qaSetOwnerInVoice: (value: boolean) => void }).__qaSetOwnerInVoice(false))
  await expect(sliderOf(page)).toBeDisabled()
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Приглушить для меня' })).toBeDisabled()
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Сбросить 100%' })).toBeDisabled()
  // <output> carries the implicit status role, so the explanation is matched by its own contract.
  const reason = page.getByTestId('member-popover').locator('p.participant-volume-reason[role="status"]')
  await expect(reason).toHaveText(DEPARTED_REASON)
  await expect(sliderOf(page)).toHaveValue('100')
  await page.screenshot({ path: info.outputPath('popover-volume-departed.png') })
  expect(await roster(page)).toEqual([{ id: 'qa-session-member', accountId: 'qa-member', volume: 100 }])
  expect(await volumeEvents(page)).toEqual([])
})

test('a replaced session of the same account keeps applying to the current row only', async ({ page }) => {
  await openProfile(page)
  await page.evaluate(() => (window as unknown as { __qaChangeSession: (accountId: string, sessionId: string) => void }).__qaChangeSession('qa-owner', 'qa-session-owner-2'))
  await page.keyboard.press('Escape')
  await openProfile(page)
  await expect(sliderOf(page)).toBeEnabled()
  await setSlider(page, '135')
  await expect(sliderOf(page)).toHaveValue('135')
  expect(await volumeEvents(page)).toEqual([{ action: 'set', sessionId: 'qa-session-owner-2', volume: 135 }])
  expect(await roster(page)).toEqual([
    { id: 'qa-session-owner-2', accountId: 'qa-owner', volume: 135 },
    { id: 'qa-session-member', accountId: 'qa-member', volume: 100 },
  ])
})

test('keyboard traversal at 200% root text covers arrows, Home, End, Enter and Space', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/tests/member_popover/fixture.html?scale=200')
  await openProfile(page)
  const slider = sliderOf(page)
  await slider.focus()
  await page.keyboard.press('Home')
  await expect(slider).toHaveValue('0')
  await expect(outputOf(page)).toHaveText('0%')
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Вернуть звук' })).toBeVisible()
  await page.keyboard.press('End')
  await expect(slider).toHaveValue('200')
  await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveValue('199')
  await expect(outputOf(page)).toHaveText('199%')
  await page.keyboard.press('Tab')
  const mute = page.getByTestId('member-popover').getByRole('button', { name: 'Приглушить для меня' })
  await expect(mute).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slider).toHaveValue('0')
  await page.keyboard.press('Tab')
  const reset = page.getByTestId('member-popover').getByRole('button', { name: 'Сбросить 100%' })
  await expect(reset).toBeFocused()
  await page.keyboard.press('Space')
  await expect(slider).toHaveValue('100')
  await expect(outputOf(page)).toHaveText('100%')
  await page.screenshot({ path: info.outputPath('popover-volume-keyboard-root200-1440.png') })
})

test('the modal sheet at 1008 and the narrow 390 layout keep the family complete', async ({ page }, info) => {
  await page.setViewportSize({ width: 1008, height: 800 })
  await page.goto('/tests/member_popover/fixture.html?scale=200')
  await openProfile(page)
  const slider = sliderOf(page)
  await expect(slider).toBeVisible()
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Приглушить для меня' })).toBeVisible()
  await expect(page.getByTestId('member-popover').getByRole('button', { name: 'Сбросить 100%' })).toBeVisible()
  await slider.focus()
  await page.keyboard.press('End')
  await expect(slider).toHaveValue('200')
  await page.screenshot({ path: info.outputPath('popover-volume-root200-1008.png') })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/tests/member_popover/fixture.html')
  await openProfile(page)
  const narrowSlider = sliderOf(page)
  await expect(narrowSlider).toBeVisible()
  const mute = page.getByTestId('member-popover').getByRole('button', { name: 'Приглушить для меня' })
  const reset = page.getByTestId('member-popover').getByRole('button', { name: 'Сбросить 100%' })
  await expect(mute).toBeVisible()
  await expect(reset).toBeVisible()
  await expect(family(page).locator('.participant-volume-note')).toBeVisible()
  const boxes = await Promise.all([mute.boundingBox(), reset.boundingBox(), family(page).boundingBox()])
  for (const box of boxes.slice(0, 2)) expect(box!.height).toBeGreaterThanOrEqual(40)
  expect(boxes[0]!.y + boxes[0]!.height).toBeLessThanOrEqual(boxes[1]!.y)
  expect(boxes[2]!.x).toBeGreaterThanOrEqual(0)
  expect(boxes[2]!.x + boxes[2]!.width).toBeLessThanOrEqual(390)
  await narrowSlider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(narrowSlider).toHaveValue('101')
  await expect(page.getByTestId('member-popover')).toBeVisible()
  await page.screenshot({ path: info.outputPath('popover-volume-narrow-390.png') })
})