import { expect, test, type Locator, type Page } from '@playwright/test'
import { routes } from '../microcopy/routes'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'

// The actual voice-shortcut reset under both real fixtures: the settings-hierarchy audio surface
// proves the migrated control keeps the Codex baseline geometry (the x/y/w/h rects pinned per
// width), whole rings, the baseline contrast pins and no horizontal overflow on a natural Tab
// walk, while the native voice_shortcuts fixture proves the real persistence — a focused keyboard
// reset and a reset while an assignment is recording both clear Ctrl+Alt+M and Ctrl+Alt+D through
// the real state, the saved bindings stay cleared after reload and a keydown after the reset is
// never captured. The reset is synchronous and always enabled: no busy or disabled gate, and the
// named owner function clears the recording state and emits exactly the original reset command.

const LABEL = 'Сбросить быстрые клавиши'
const resetOf = (page: Page): Locator => page.getByRole('button', { name: LABEL, exact: true })
const assignOf = (page: Page, action: string): Locator => page.getByRole('button', { name: `Назначить сочетание: ${action}`, exact: true })
const dispatch = (control: Locator) => control.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const unset = (page: Page) => page.getByText('Не назначено', { exact: true })

async function openAudio(page: Page, width: number, height: number, scale: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await routes(page)
  await page.goto(`/tests/settings_hierarchy/fixture.html?surface=audio&scale=${scale * 100}`)
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('heading', { name: 'Настройки аудио', exact: true })).toBeVisible()
}

async function openReal(page: Page): Promise<void> {
  await page.goto('/tests/voice_shortcuts/fixture.html')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
}

async function assignBoth(page: Page): Promise<void> {
  await assignOf(page, 'микрофон').click(); await page.keyboard.press('Control+Alt+m'); await expect(page.getByText('Ctrl+Alt+M', { exact: true })).toBeVisible()
  await assignOf(page, 'выключить звук').click(); await page.keyboard.press('Control+Alt+d'); await expect(page.getByText('Ctrl+Alt+D', { exact: true })).toBeVisible()
}

test('the shortcut reset renders through the shared secondary ActionButton without a busy gate', async ({ page }) => {
  await openAudio(page, 1440, 900, 1)
  const reset = resetOf(page)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await expect(reset).toHaveAttribute('type', 'button')
  await expect(reset.locator('.action-button__label')).toHaveText(LABEL)
  await expect(reset).not.toHaveAttribute('aria-busy')
  await expect(reset).toBeEnabled()
})

test('a focused keyboard reset clears both saved bindings and keeps focus after Enter and Space', async ({ page }) => {
  await openAudio(page, 1440, 900, 1)
  await assignBoth(page)
  const reset = resetOf(page)
  await reset.focus(); await page.keyboard.press('Enter')
  await expect(unset(page)).toHaveCount(2)
  await expect(reset).toBeFocused()
  await assignBoth(page)
  await reset.focus(); await page.keyboard.press('Space')
  await expect(unset(page)).toHaveCount(2)
  await expect(reset).toBeFocused()
})

test('a reset while an assignment is recording cancels the capture and leaves no binding', async ({ page }) => {
  await openReal(page)
  const mic = assignOf(page, 'микрофон')
  await mic.click(); await expect(mic).toHaveText('Нажмите сочетание…')
  await dispatch(resetOf(page))
  await expect(mic).toHaveText('Назначить')
  await mic.dispatchEvent('keydown', { key: 'm', code: 'KeyM', ctrlKey: true, altKey: true })
  await expect(mic).toHaveText('Назначить')
  await expect(unset(page)).toHaveCount(2)
})

test('the real reset clears both saved bindings and they stay cleared after reload', async ({ page }) => {
  await openReal(page)
  await assignBoth(page)
  await resetOf(page).click()
  await expect(unset(page)).toHaveCount(2)
  await page.reload()
  await expect(unset(page)).toHaveCount(2)
})

test('the shortcut reset keeps whole rings, the baseline geometry and no horizontal overflow at all widths', async ({ page }) => {
  // The Codex packet-4e baseline probes (review/issue952/packet4e-shortcut-baseline) recorded
  // viewport rects under their own focus procedure (centered landings y251/y357 at the root-200
  // widths; a no-scroll y848 at desktop), while the natural Tab walk lands bottom-flush plus the
  // owner's 8px scroll margin (RED/GREEN: y502→494, y681→673, y848→840), so the scroll-invariant
  // box (x, width, height) is pinned at every width. Whole rings at the real landings, the
  // baseline contrast pins, the fit checks and the retained batteries carry the preservation.
  const baseline: Record<string, { x: number; width: number; height: number }> = {
    '393x852-2': { x: 66, width: 261, height: 138 },
    '320x640-2': { x: 66, width: 188, height: 138 },
    '1440x900-1': { x: 330, width: 330, height: 38 },
  }
  for (const [width, height, scale] of [[393, 852, 2], [320, 640, 2], [1440, 900, 1]] as const) {
    await openAudio(page, width, height, scale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reset = resetOf(page)
    const tag = `audio-shortcut-reset-${width}x${height}-root-${scale * 100}`
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(excess, `${width}px no horizontal document overflow`).toBeLessThanOrEqual(1)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await tabTo(page, reset, tag)
    await expect(reset).toBeFocused()
    const rect = await reset.evaluate(element => { const box = element.getBoundingClientRect(); return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } })
    expect.soft(rect, `${tag} the baseline geometry is preserved`).toEqual(expect.objectContaining(baseline[`${width}x${height}-${scale}`]))
    await assertRingFullyVisible(reset, tag)
    await page.mouse.move(0, 0)
    const metrics = await assertEdgeContract(reset, page, tag)
    expect.soft(metrics.pressedText, `${tag} active contrast keeps its baseline floor`).toBeGreaterThanOrEqual(12.058)
    expect.soft(metrics.normalBorderBoundary, `${tag} edge contrast keeps its baseline floor`).toBeGreaterThanOrEqual(3.952)
    expect.soft(metrics.focusRing, `${tag} ring contrast keeps its baseline floor`).toBeGreaterThanOrEqual(7.77)
    const fit = await reset.evaluate(element => {
      const box = element.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(element)
      return { sized: box.height >= parseFloat(getComputedStyle(element).minHeight), label: [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }
    })
    expect.soft(fit.sized, `${tag} the control keeps its full size`).toBe(true)
    expect.soft(fit.label, `${tag} the visible label stays inside its box`).toBe(true)
  }
})