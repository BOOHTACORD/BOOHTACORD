import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { contrastRatio, keyboardTo, mountCreateForm, openCreateDialog, parseRgb, readTokens } from './text_field_fixture'

// The ring is painted by the shared :focus-visible token with a 3px offset, so it
// lands on the surfaces around the control, not on the control fill itself. Every
// surface the ring actually touches must clear the 3:1 non-text contrast floor,
// and the selected-option fill is recorded as the neighbouring observation.
test('focus indicator contrast is measured against neighbouring surfaces', async ({ page }, testInfo) => {
  await mountCreateForm(page, {
    categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }],
    permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false },
  })
  const dialog = await openCreateDialog(page, 'channel')
  const selected = await keyboardTo(page, dialog.getByRole('button', { name: 'Текстовый', exact: true }), 'kind-text')
  expect(selected.outlineStyle).not.toBe('none')
  const tokens = await readTokens(page)
  const focus = parseRgb(tokens['--gc-focus']!)
  const ringSurfaces: Record<string, number> = {
    dialogSurface: contrastRatio(focus, parseRgb(tokens['--gc-surface']!)),
    inputBackground: contrastRatio(focus, parseRgb(tokens['--gc-input']!)),
    sidebarBehindRing: contrastRatio(focus, parseRgb(tokens['--gc-sidebar']!)),
    canvas: contrastRatio(focus, parseRgb(tokens['--gc-canvas']!)),
  }
  const selectedOptionFill = contrastRatio(focus, parseRgb(tokens['--gc-accent']!))
  const evidence = { tokens, ringSurfaces, selectedOptionFill, note: 'ring paints around the selected option on the sidebar gap, not on the accent fill' }
  writeFileSync(testInfo.outputPath('focus-contrast.json'), JSON.stringify(evidence, null, 2))
  for (const [surface, ratio] of Object.entries(ringSurfaces)) expect(ratio, `${surface} contrast`).toBeGreaterThanOrEqual(3)
})

test('the error border and error text stay distinguishable without colour-only meaning', async ({ page }, testInfo) => {
  await page.route('**/api/v1/categories', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) }))
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  const before = await input.evaluate(element => getComputedStyle(element).borderColor)
  await input.fill('QA contrast error')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toBeVisible()
  const observed = await input.evaluate(element => ({
    border: getComputedStyle(element).borderColor,
    invalid: element.getAttribute('aria-invalid'),
    describedBy: element.getAttribute('aria-describedby'),
    errorText: document.getElementById(element.getAttribute('aria-describedby') ?? '')?.textContent ?? null,
    errorColor: getComputedStyle(document.getElementById(element.getAttribute('aria-describedby') ?? '')!).color,
  }))
  writeFileSync(testInfo.outputPath('error-state-colors.json'), JSON.stringify({ before, observed }, null, 2))
  expect(observed.border).not.toBe(before)
  expect(observed.invalid).toBe('true')
  expect(observed.errorText).toContain('Сервис временно не отвечает')
})