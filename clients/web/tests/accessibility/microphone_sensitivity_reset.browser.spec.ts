import { expect, test, type Locator, type Page } from '@playwright/test'
import { routes } from '../microcopy/routes'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'

// The actual VAD sensitivity reset under the real settings-hierarchy audio fixture and runtime:
// the reset stays enabled in both modes — in PTT the slider is natively disabled while the saved
// inactive threshold is still resettable — and the named owner reset changes only the threshold to
// -50 synchronously through the real runtime, keeping the mode, the meter, the status alerts and
// the focused trigger's focus intact. The control renders through the shared secondary
// ActionButton with the existing exact label, without any busy or disabled gate.

const LABEL = 'Сбросить чувствительность'
const thresholdOf = (page: Page): Locator => page.getByRole('slider', { name: /Чувствительность/ })
const resetOf = (page: Page): Locator => page.getByRole('button', { name: LABEL, exact: true })
const modeOf = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true })
const dispatch = (reset: Locator) => reset.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const moveTo = (threshold: Locator, value: string) => threshold.evaluate((element, next) => { (element as HTMLInputElement).value = next; element.dispatchEvent(new Event('input', { bubbles: true })) }, value)

async function openSensitivity(page: Page, width: number, height: number, scale: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await routes(page)
  await page.goto(`/tests/settings_hierarchy/fixture.html?surface=audio&scale=${scale * 100}`)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Настройки аудио', exact: true })).toBeVisible()
}

test('a dispatched reset restores -50 in VAD and keeps the mode and the meter', async ({ page }) => {
  await openSensitivity(page, 1440, 900, 1)
  const threshold = thresholdOf(page), reset = resetOf(page)
  await expect(threshold).toBeEnabled()
  await moveTo(threshold, '-62')
  await expect(threshold).toHaveValue('-62')
  await dispatch(reset)
  await expect(threshold).toHaveValue('-50')
  await expect(modeOf(page, 'По голосу')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('meter', { name: 'Уровень микрофона до усиления', exact: true })).toBeVisible()
  await expect(page.locator('.microphone-control').getByRole('alert')).toHaveCount(0)
})

test('in PTT the slider stays disabled, the enabled reset restores the saved -63 and the mode stays pressed', async ({ page }) => {
  await openSensitivity(page, 1440, 900, 1)
  const threshold = thresholdOf(page), reset = resetOf(page)
  await moveTo(threshold, '-63')
  await modeOf(page, 'По нажатию').click()
  await expect(threshold).toBeDisabled()
  await expect(page.getByText('В режиме PTT порог не используется.')).toBeVisible()
  await expect(reset).toBeEnabled()
  await reset.click()
  await expect(threshold).toHaveValue('-50')
  await expect(modeOf(page, 'По нажатию')).toHaveAttribute('aria-pressed', 'true')
  await expect(reset).toBeFocused()
})

test('a focused trigger reset stays focused after Enter and Space', async ({ page }) => {
  await openSensitivity(page, 1440, 900, 1)
  const threshold = thresholdOf(page), reset = resetOf(page)
  await moveTo(threshold, '-62')
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect(threshold).toHaveValue('-50')
  await expect(reset).toBeFocused()
  await moveTo(threshold, '-62')
  await reset.focus()
  await page.keyboard.press('Space')
  await expect(threshold).toHaveValue('-50')
  await expect(reset).toBeFocused()
  await expect(modeOf(page, 'По голосу')).toHaveAttribute('aria-pressed', 'true')
})

test('the sensitivity reset keeps whole rings and no horizontal overflow at all widths', async ({ page }) => {
  for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) {
    await openSensitivity(page, width, height, scale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reset = resetOf(page)
    const tag = `microphone-sensitivity-reset-${width}x${height}-root-${scale * 100}`
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(excess, `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, reset, tag)
    await expect(reset).toBeFocused()
    await assertRingFullyVisible(reset, tag)
    await page.mouse.move(0, 0)
    await assertEdgeContract(reset, page, tag)
    const fit = await reset.evaluate(element => {
      const box = element.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(element)
      return { sized: box.height >= parseFloat(getComputedStyle(element).minHeight), label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }
    })
    expect.soft(fit.sized, `${tag} the control keeps its full size`).toBe(true)
    expect.soft(fit.label, `${tag} the visible label stays inside its box`).toBe(true)
  }
})

test('the sensitivity reset renders through the shared secondary ActionButton and stays enabled in PTT', async ({ page }) => {
  await openSensitivity(page, 1440, 900, 1)
  const reset = resetOf(page)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await expect(reset).toHaveAttribute('type', 'button')
  await expect(reset.locator('.action-button__label')).toHaveText(LABEL)
  await expect(reset).not.toHaveAttribute('aria-busy')
  await modeOf(page, 'По нажатию').click()
  await expect(reset).toBeEnabled()
})