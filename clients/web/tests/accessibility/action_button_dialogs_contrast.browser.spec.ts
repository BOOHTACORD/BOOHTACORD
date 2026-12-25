import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { contrastRatio, createPermissions, effectiveOpacity, mountConfirmation, mountCreateForm, openCreateDialog, paintOf, parseRgb, readAllTokens, tabTo } from './action_button_fixture'

// The create dialog primary/secondary pair and the shared AdminConfirmation destructive/secondary
// pair are measured on resolved styles in normal, hover, pressed and focus states. The focus ring
// is painted by the shared foundation :focus-visible token, so every surface it touches must clear
// the 3:1 non-text floor. Disabled compositing is recorded separately, never asserted as active.
const TEXT_FLOOR = 4.5
const INDICATOR_FLOOR = 3

test('create dialog primary and secondary clears 4.5:1 across states with a measurable ring', async ({ page }, testInfo) => {
  // category.create stays off so the global trigger opens the channel dialog directly.
  await mountCreateForm(page, { categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }], permissions: { ...createPermissions, 'category.create': false } })
  const dialog = await openCreateDialog(page, 'channel')
  const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const tokens = await readAllTokens(page)
  const states: Record<string, number> = {}

  const normal = await paintOf(submit)
  states.submitNormal = contrastRatio(parseRgb(normal.color), parseRgb(normal.backgroundColor))
  await submit.hover()
  const hover = await paintOf(submit)
  states.submitHover = contrastRatio(parseRgb(hover.color), parseRgb(hover.backgroundColor))
  await page.mouse.down()
  const pressed = await paintOf(submit)
  states.submitPressed = contrastRatio(parseRgb(pressed.color), parseRgb(pressed.backgroundColor))
  await page.mouse.up()
  // The native required gate on the name field stops the empty draft before any submit event,
  // so the dialog simply stays open and the measurement sequence can continue.
  await expect(dialog).toBeVisible()
  await tabTo(page, submit, 'create-submit')
  const focusPaint = await paintOf(submit)
  states.submitFocus = contrastRatio(parseRgb(focusPaint.color), parseRgb(focusPaint.backgroundColor))
  const ring = { sidebar: contrastRatio(parseRgb(focusPaint.outlineColor), parseRgb(tokens['--gc-sidebar']!)), surface: contrastRatio(parseRgb(focusPaint.outlineColor), parseRgb(tokens['--gc-surface']!)), canvas: contrastRatio(parseRgb(focusPaint.outlineColor), parseRgb(tokens['--gc-canvas']!)) }
  await page.screenshot({ path: testInfo.outputPath('create-dialog-action-buttons.png') })
  await cancel.hover()
  const cancelHover = await paintOf(cancel)
  states.cancelHover = contrastRatio(parseRgb(cancelHover.color), parseRgb(cancelHover.backgroundColor))
  await page.mouse.down()
  const cancelPressed = await paintOf(cancel)
  states.cancelPressed = contrastRatio(parseRgb(cancelPressed.color), parseRgb(cancelPressed.backgroundColor))
  await page.mouse.up()
  await expect(dialog).toBeHidden()

  for (const [state, ratio] of Object.entries(states)) expect(ratio, `${state} text contrast`).toBeGreaterThanOrEqual(TEXT_FLOOR)
  for (const [surface, ratio] of Object.entries(ring)) expect(ratio, `ring against ${surface}`).toBeGreaterThanOrEqual(INDICATOR_FLOOR)
  writeFileSync(testInfo.outputPath('create-dialog-contrast.json'), JSON.stringify({ tokens, states, ring }, null, 2))
})

test('shared confirmation destructive and secondary clears 4.5:1 and captures the destructive dialog', async ({ page }, testInfo) => {
  await mountConfirmation(page)
  await page.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Архивировать', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const tokens = await readAllTokens(page)
  const states: Record<string, number> = {}

  states.confirmNormal = contrastRatio(parseRgb((await paintOf(confirm)).color), parseRgb((await paintOf(confirm)).backgroundColor))
  await expect(cancel).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('destructive-confirmation-action-button.png') })
  await confirm.hover()
  states.confirmHover = contrastRatio(parseRgb((await paintOf(confirm)).color), parseRgb((await paintOf(confirm)).backgroundColor))
  await page.mouse.down()
  states.confirmPressed = contrastRatio(parseRgb((await paintOf(confirm)).color), parseRgb((await paintOf(confirm)).backgroundColor))
  await page.mouse.up()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
  await tabTo(page, confirm, 'confirm-destructive')
  const focusPaint = await paintOf(confirm)
  states.confirmFocus = contrastRatio(parseRgb(focusPaint.color), parseRgb(focusPaint.backgroundColor))
  const ring = contrastRatio(parseRgb(focusPaint.outlineColor), parseRgb(tokens['--gc-surface-raised']!))
  await cancel.hover()
  states.cancelHover = contrastRatio(parseRgb((await paintOf(cancel)).color), parseRgb((await paintOf(cancel)).backgroundColor))
  await page.mouse.down()
  states.cancelPressed = contrastRatio(parseRgb((await paintOf(cancel)).color), parseRgb((await paintOf(cancel)).backgroundColor))
  await page.mouse.up()
  await expect(dialog).toBeHidden()

  for (const [state, ratio] of Object.entries(states)) expect(ratio, `${state} text contrast`).toBeGreaterThanOrEqual(TEXT_FLOOR)
  expect(ring, 'confirmation ring against raised surface').toBeGreaterThanOrEqual(INDICATOR_FLOOR)
  writeFileSync(testInfo.outputPath('confirmation-contrast.json'), JSON.stringify({ tokens, states, ring }, null, 2))
})

test('disabled create submit compositing is recorded separately from active text', async ({ page }, testInfo) => {
  // No categories and no category.create: the channel submit is disabled for a missing section.
  await mountCreateForm(page, { permissions: { ...createPermissions, 'category.create': false } })
  const dialog = await openCreateDialog(page, 'channel')
  const submit = dialog.getByRole('button', { name: 'Создать канал', exact: true })
  await expect(submit).toBeDisabled()
  const tokens = await readAllTokens(page)
  const paint = await paintOf(submit)
  const opacity = await effectiveOpacity(submit)
  const blended = parseRgb(paint.backgroundColor).map((channel, index) => channel * opacity + parseRgb(tokens['--gc-sidebar']!)[index]! * (1 - opacity))
  const record = { paint, opacity, disabledCompositedRatio: contrastRatio(parseRgb(paint.color), blended), note: 'disabled is recorded, not asserted as active-text contrast' }
  writeFileSync(testInfo.outputPath('create-dialog-disabled.json'), JSON.stringify(record, null, 2))
  expect(opacity).toBeLessThan(1)
})