import { expect, test, type Locator, type Page } from '@playwright/test'
import { routes } from '../microcopy/routes'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'

// The actual microphone gain reset under the real settings-hierarchy audio fixture and runtime:
// while AGC owns the level the control is natively disabled and the owner — not the rendered
// disabled attribute — refuses every synthetic click, so the remembered manual value survives
// untouched; the same dispatch is admitted once AGC is off and restores 100 synchronously through
// the real runtime; a focused trigger keeps its focus after Enter and Space.

const LABEL = 'Сбросить громкость'
const gainOf = (page: Page): Locator => page.getByRole('slider', { name: /Громкость микрофона/ })
const resetOf = (page: Page): Locator => page.getByRole('button', { name: LABEL, exact: true })
const agcOf = (page: Page): Locator => page.getByRole('switch', { name: /Автоматическая громкость/ })
const dispatch = (reset: Locator) => reset.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))

async function openGain(page: Page, width: number, height: number, scale: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await routes(page)
  await page.goto(`/tests/settings_hierarchy/fixture.html?surface=audio&scale=${scale * 100}`)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Настройки аудио', exact: true })).toBeVisible()
}

async function setManual(page: Page, value: string): Promise<void> {
  await gainOf(page).evaluate((element, next) => { (element as HTMLInputElement).value = next; element.dispatchEvent(new Event('input', { bubbles: true })) }, value)
  await expect(gainOf(page)).toHaveValue(value)
}

test('a synthetic click while AGC is on is refused and the remembered manual value survives', async ({ page }) => {
  await openGain(page, 1440, 900, 1)
  await setManual(page, '175')
  const reset = resetOf(page)
  await agcOf(page).check()
  await expect(reset).toBeDisabled()
  await expect(gainOf(page)).toBeDisabled()
  await dispatch(reset)
  await agcOf(page).uncheck()
  await expect(gainOf(page)).toHaveValue('175')
  await expect(agcOf(page)).not.toBeChecked()
  await dispatch(reset)
  await expect(gainOf(page)).toHaveValue('100')
})

test('a focused trigger reset stays focused after Enter and Space', async ({ page }) => {
  await openGain(page, 1440, 900, 1)
  await setManual(page, '175')
  const reset = resetOf(page)
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect(gainOf(page)).toHaveValue('100')
  await expect(reset).toBeFocused()
  await setManual(page, '175')
  await reset.focus()
  await page.keyboard.press('Space')
  await expect(gainOf(page)).toHaveValue('100')
  await expect(reset).toBeFocused()
  await agcOf(page).check()
  await expect(page.getByText('Управляется автоматически. Ручное значение сохранено: 100%.')).toBeVisible()
})

test('the gain reset keeps whole rings and no horizontal overflow at all widths', async ({ page }) => {
  for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) { // 393 first: the native top clipping fails with its real numbers.
    await openGain(page, width, height, scale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reset = resetOf(page)
    const tag = `microphone-gain-reset-${width}x${height}-root-${scale * 100}`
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

test('the gain reset renders through the shared secondary ActionButton with the native disabled gate', async ({ page }) => {
  await openGain(page, 1440, 900, 1)
  const reset = resetOf(page)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await expect(reset).toHaveAttribute('type', 'button')
  await expect(reset.locator('.action-button__label')).toHaveText(LABEL)
  await agcOf(page).check()
  await expect(reset).toBeDisabled()
  await expect(reset).toHaveAttribute('disabled', '')
  await agcOf(page).uncheck()
  await expect(reset).toBeEnabled()
})