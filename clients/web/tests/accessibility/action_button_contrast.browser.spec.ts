import { writeFileSync } from 'node:fs'
import { type Locator, type Page, expect, test } from '@playwright/test'
import { contrastRatio, effectiveOpacity, mountAdminTopology, paintOf, parseRgb, readAllTokens, selectTextChannel, tabTo } from './action_button_fixture'

// Computed real-DOM regression on the actual administrator topology destructive form.
// The pre-#952 override forced white on --gc-danger (#EF4444, ~3.76:1) on the archive/close
// submit; every active state must clear 4.5:1 on the resolved composited pair, and the
// negative control must reject that original pair from resolved styles, not a token string.
const TEXT_FLOOR = 4.5
const INDICATOR_FLOOR = 3

function rgbOf(value: number[]): string {
  return `rgb(${value.join(', ')})`
}

async function adminDestructiveSubmit(page: Page): Promise<Locator> {
  await mountAdminTopology(page)
  await selectTextChannel(page)
  return page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]')
}

test('the actual admin destructive submit clears 4.5:1 in normal, hover, pressed and focus states', async ({ page }, testInfo) => {
  const submit = await adminDestructiveSubmit(page)
  await expect(submit).toBeVisible()
  const tokens = await readAllTokens(page)
  const states: Record<string, number> = {}
  const paints: Record<string, unknown> = {}

  paints.normal = await paintOf(submit)
  states.normal = contrastRatio(parseRgb(paints.normal.color), parseRgb(paints.normal.backgroundColor))

  await submit.hover()
  paints.hover = await paintOf(submit)
  states.hover = contrastRatio(parseRgb(paints.hover.color), parseRgb(paints.hover.backgroundColor))

  await page.mouse.down()
  paints.pressed = await paintOf(submit)
  states.pressed = contrastRatio(parseRgb(paints.pressed.color), parseRgb(paints.pressed.backgroundColor))
  await page.mouse.up()
  await expect(page.getByRole('dialog', { name: 'Подтверждение архивации' })).toBeVisible()
  await page.keyboard.press('Escape')

  await tabTo(page, submit, 'admin-destructive')
  paints.focus = await paintOf(submit)
  states.focus = contrastRatio(parseRgb(paints.focus.color), parseRgb(paints.focus.backgroundColor))
  const ringSurface = contrastRatio(parseRgb(paints.focus.outlineColor), parseRgb(tokens['--gc-surface']!))
  const disabledOpacity = await effectiveOpacity(submit)
  writeFileSync(testInfo.outputPath('admin-destructive-contrast.json'), JSON.stringify({ tokens, states, paints, ringSurface, disabledOpacity, note: 'disabled recorded separately; not an active-text assertion' }, null, 2))

  for (const [state, ratio] of Object.entries(states)) expect(ratio, `${state} text contrast`).toBeGreaterThanOrEqual(TEXT_FLOOR)
  expect(ringSurface, 'focus ring against surface').toBeGreaterThanOrEqual(INDICATOR_FLOOR)
  expect(paints.focus.outlineStyle).not.toBe('none')
})

test('the negative control rejects the original white-on-danger pair from resolved styles', async ({ page }) => {
  const submit = await adminDestructiveSubmit(page)
  const tokens = await readAllTokens(page)
  const originalPair = contrastRatio(parseRgb('#FFFFFF'), parseRgb(tokens['--gc-danger']!))
  const semanticPair = contrastRatio(parseRgb(tokens['--gc-on-danger']!), parseRgb(tokens['--gc-danger-solid']!))
  // The control discriminates: the original pair is below the floor and the semantic pair above.
  expect(originalPair).toBeLessThan(TEXT_FLOOR)
  expect(semanticPair).toBeGreaterThanOrEqual(TEXT_FLOOR)
  const paint = await paintOf(submit)
  // The rendered fill is no longer the rejected --gc-danger pair; the semantic solid pair is.
  expect(paint.backgroundColor).not.toBe(rgbOf(parseRgb(tokens['--gc-danger']!)))
  expect(paint.backgroundColor).toBe(rgbOf(parseRgb(tokens['--gc-danger-solid']!)))
})

test('deferred admin observations are recorded without a green claim', async ({ page }, testInfo) => {
  await mountAdminTopology(page)
  const tokens = await readAllTokens(page)
  await selectTextChannel(page)
  const dangerHeading = page.locator('.admin-topology-danger h4')
  const selectedTreeButton = page.getByRole('button', { name: 'Выбрать текстовый канал Чат команды', exact: true })
  // Keyboard re-focus so the :focus-visible ring paints, matching a real keyboard user.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  const treePaint = await paintOf(selectedTreeButton)
  const headingPaint = await paintOf(dangerHeading)
  const observations = {
    dangerHeadingOnSurface: contrastRatio(parseRgb(headingPaint.color), parseRgb(tokens['--gc-surface']!)),
    treeRingOnSelectedSurface: contrastRatio(parseRgb(treePaint.outlineColor), parseRgb(tokens['--gc-surface-selected']!)),
    note: 'text/indicator overrides deferred to the #952 admin-action packet; recorded here, asserted nowhere in this leaf',
  }
  writeFileSync(testInfo.outputPath('admin-deferred-observations.json'), JSON.stringify({ tokens, observations }, null, 2))
  expect(observations.dangerHeadingOnSurface).toBeGreaterThan(0)
  expect(observations.treeRingOnSelectedSurface).toBeGreaterThan(0)
})