import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { focusVisual, keyboardTo, mountCreateForm, openCreateDialog, type FocusVisual } from './text_field_fixture'

// Issue #954 RED: the inherited `.topology-dialog-fields input:focus { outline: none; }`
// outranks the shared :focus-visible token, so the keyboard ring never paints. The
// close button is the negative control: it keeps the global ring and proves the
// measurement sees a working indicator.
test('name input paints the shared focus ring after Tab and Shift+Tab', async ({ page }, testInfo) => {
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await expect(input).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const close = dialog.getByRole('button', { name: 'Закрыть', exact: true })
  await expect(close).toBeFocused()
  const control = await focusVisual(close)
  const focused = await keyboardTo(page, input, 'name')
  writeFileSync(testInfo.outputPath('focus-computed.json'), JSON.stringify({ control, focused }, null, 2))
  await page.screenshot({ path: testInfo.outputPath('name-input-keyboard-focus.png') })
  expect(control.outlineStyle).toBe('solid')
  expect(control.outlineWidth).toBe('2px')
  expect(focused.focusVisible).toBe(true)
  expect(focused.outlineStyle).not.toBe('none')
  expect(focused.outlineWidth).toBe('2px')
  expect(focused.outlineColor).toBe('rgb(180, 164, 255)')
})

test('keyboard walk shows the ring on input, select, kind options and actions', async ({ page }, testInfo) => {
  await mountCreateForm(page, {
    categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }],
    permissions: { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false },
  })
  const dialog = await openCreateDialog(page, 'channel')
  const walk: Array<[string, Parameters<typeof keyboardTo>[1], string]> = [
    ['name', dialog.getByLabel('Название канала'), 'name'],
    ['section-select', dialog.getByLabel('Раздел'), 'select'],
    ['voice-option', dialog.getByRole('button', { name: 'Голосовой', exact: true }), 'voice'],
    ['cancel', dialog.getByRole('button', { name: 'Отмена', exact: true }), 'cancel'],
    ['submit', dialog.getByRole('button', { name: 'Создать канал', exact: true }), 'submit'],
    ['close', dialog.getByRole('button', { name: 'Закрыть', exact: true }), 'close'],
  ]
  const observed: Record<string, FocusVisual> = {}
  for (const [label, control, tag] of walk) observed[label] = await keyboardTo(page, control, tag)
  writeFileSync(testInfo.outputPath('focus-walk.json'), JSON.stringify(observed, null, 2))
  for (const [label, visual] of Object.entries(observed)) {
    expect(visual.focusVisible, `${label} focus-visible`).toBe(true)
    expect(visual.outlineStyle, `${label} outline`).toBe('solid')
    expect(visual.outlineWidth, `${label} outline width`).toBe('2px')
    expect(visual.outlineColor, `${label} outline color`).toBe('rgb(180, 164, 255)')
  }
})

test('the ring survives the error state while the explanation stays available', async ({ page }, testInfo) => {
  await page.route('**/api/v1/categories', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) }))
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA error ring')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  const focused = await keyboardTo(page, input, 'name')
  writeFileSync(testInfo.outputPath('focus-error-state.json'), JSON.stringify(focused, null, 2))
  await page.screenshot({ path: testInfo.outputPath('name-input-focus-error.png') })
  expect(await dialog.getByRole('alert').count()).toBe(1)
  expect(focused.focusVisible).toBe(true)
  expect(focused.outlineStyle).not.toBe('none')
  expect(focused.outlineWidth).toBe('2px')
})