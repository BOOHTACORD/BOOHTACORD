import { expect, test } from '@playwright/test'
import { createPermissions, mountConfirmation, mountCreateForm, openCreateDialog } from './action_button_fixture'

// ActionButton contract on the real consumer dialogs: variant classes and native type arrive
// through attrs fallthrough, busy is announced without disabling the control by itself, and
// every preserved native behavior (autofocus, Enter, Escape, backdrop, focus return) holds.
const channelPermissions = { ...createPermissions, 'category.create': false }

test('the shared confirmation keeps its native dialog contract on top of the ActionButton variants', async ({ page }) => {
  await mountConfirmation(page)
  const trigger = page.getByRole('button', { name: 'Архивировать канал', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Архивировать', exact: true })
  await expect(dialog).toBeVisible()
  await expect(cancel).toHaveClass(/action-button--secondary/)
  await expect(confirm).toHaveClass(/action-button--destructive/)
  await expect(cancel).toHaveAttribute('type', 'button')
  await expect(confirm).toHaveAttribute('type', 'button')
  expect(await confirm.getAttribute('aria-busy')).toBeNull()
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(1, 1)
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('the creation dialog keeps native submit, Enter submission and the busy contract', async ({ page }) => {
  let requests = 0
  let release!: () => void
  let started!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const firstStarted = new Promise<void>(resolve => { started = resolve })
  await page.route('**/api/v1/**', async route => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); return }
    requests++
    if (requests === 1) {
      started()
      await held
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Сервис временно недоступен.' } }) })
      return
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await mountCreateForm(page, { categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }], permissions: channelPermissions })
  const dialog = await openCreateDialog(page, 'channel')
  // The label swaps to the busy name, so the stable handle is the native submit control itself;
  // the visible label span (the reserved busy label is hidden) carries the text assertion.
  const submit = dialog.locator('.topology-dialog-actions button[type=submit]')
  const submitLabel = submit.locator('.action-button__label:not(.action-button__label--hidden)')
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  await expect(submit).toHaveClass(/action-button--primary/)
  await expect(cancel).toHaveClass(/action-button--secondary/)
  await expect(submit).toHaveAttribute('type', 'submit')
  await expect(cancel).toHaveAttribute('type', 'button')
  await expect(submitLabel).toHaveText('Создать канал')
  await expect(submit).toBeEnabled()
  const name = dialog.getByLabel('Название канала')
  await name.fill('Канал команды')
  const idleBox = await submit.boundingBox()
  await name.press('Enter')
  await firstStarted
  expect(requests).toBe(1)
  await expect(submitLabel).toHaveText('Создаём…')
  await expect(submit).toBeDisabled()
  expect(await submit.getAttribute('aria-busy')).toBe('true')
  const busyBox = await submit.boundingBox()
  expect(Math.abs(busyBox!.width - idleBox!.width), 'busy keeps the control width').toBeLessThanOrEqual(1)
  expect(Math.abs(busyBox!.height - idleBox!.height), 'busy keeps the control height').toBeLessThanOrEqual(1)
  await dialog.evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await dialog.evaluate(form => form.querySelector('button[type=submit]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  expect(requests, 'duplicate submits are ignored while busy').toBe(1)
  release()
  await expect(dialog.getByRole('alert')).toContainText('Сервис временно не отвечает')
  await expect(submitLabel).toHaveText('Создать канал')
  expect(await submit.getAttribute('aria-busy')).toBeNull()
  await expect(submit).toBeEnabled()
  await expect(name).toHaveValue('Канал команды')
})