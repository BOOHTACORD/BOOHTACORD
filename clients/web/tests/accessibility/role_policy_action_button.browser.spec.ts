import { expect, test } from '@playwright/test'
import { tabTo } from './action_button_fixture'
import { assertEdgeContract, assertRingFullyVisible } from './edge_contract_fixture'
import { labelParity, mountRoleShell, rolePageBody } from './role_policy_shell_fixture'

// The role policy owner keeps its domain semantics (draft, revision, 409 review, admin lock, denied
// gate) while its four command controls render through the shared ActionButton. The production admin
// shell fixture: variants, label paint, pending mutation, reset/cancel/409, edges and ring at
// desktop and 393x852/200% on the real nested .admin-panel scroller.

test('the four role command controls render shared action buttons and keep resolved paint', async ({ page }) => {
  await page.route('**/api/v1/admin/roles**', route => route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) }))
  await mountRoleShell(page)
  const refresh = page.locator('.admin-section-heading .action-button--secondary')
  const save = page.locator('.role-policy-actions .action-button--primary')
  await expect(refresh).toHaveCount(1)
  await expect(page.locator('.role-policy-actions .action-button--secondary')).toHaveCount(2)
  await expect(save).toHaveCount(1)
  await expect(page.locator('.role-policy-actions button:not(.action-button), .admin-section-heading button:not(.action-button)')).toHaveCount(0)
  for (const control of [refresh, page.getByRole('button', { name: 'По умолчанию', exact: true }), page.getByRole('button', { name: 'Отменить', exact: true }), save]) {
    const paint = await labelParity(control)
    expect(paint.labelColor, 'label keeps the variant foreground').toBe(paint.buttonColor)
    expect(paint.labelFont, 'label keeps the control typography').toBe(paint.buttonFont)
  }
  await page.getByRole('tab', { name: 'Администратор' }).click()
  await expect(page.getByRole('checkbox', { name: 'Создавать текстовые каналы' })).toBeDisabled()
  await expect(save).toBeDisabled()
  await page.getByRole('tab', { name: 'Пользователь' }).click()
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  await expect(save).toBeEnabled()
  const status = page.locator('.role-policy-actions > span[role="status"]')
  await expect(status).toHaveText('Есть несохранённые изменения')
})

test('one mutation stays pending once while reset, cancel and the 409 review keep owner semantics', async ({ page }) => {
  let writes = 0
  let saved = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/roles**', async route => {
    if (route.request().method() === 'GET') { await route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(saved) }); return }
    writes++
    if (writes === 1) { await held; saved = true; await route.fulfill({ status: 204, body: '' }); return }
    if (writes === 2) { await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'PERMISSIONS_REVISION_CONFLICT', message: 'Настройки изменились.' } }) }); return }
    saved = true; await route.fulfill({ status: 204, body: '' })
  })
  await mountRoleShell(page)
  const create = page.getByRole('checkbox', { name: 'Создавать текстовые каналы' })
  const save = page.locator('.role-policy-actions .action-button--primary')
  await create.check()
  await save.click()
  await expect(save).toBeDisabled()
  await expect(page.locator('.role-policy-status')).toHaveText('Сохраняем…')
  await save.dispatchEvent('click')
  expect(writes, 'no duplicate mutation while pending').toBe(1)
  release()
  await expect(page.locator('.admin-status')).toHaveText('Разрешения участников сохранены.')
  await page.getByRole('checkbox', { name: 'Удалять текстовые каналы' }).check()
  await page.getByRole('button', { name: 'По умолчанию', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Удалять текстовые каналы' })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Создавать голосовые каналы' })).toBeChecked()
  await expect(page.locator('.admin-status')).toHaveText('Загружены значения по умолчанию. Нажмите «Сохранить».')
  await page.getByRole('checkbox', { name: 'Удалять пустые разделы' }).check()
  await page.getByRole('button', { name: 'Отменить', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Создавать голосовые каналы' })).not.toBeChecked()
  await expect(save).toBeDisabled()
  await expect(page.locator('.role-policy-status')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Создавать разделы' }).check()
  await save.click()
  await expect(page.getByRole('alert')).toHaveText('Настройки уже изменены другим администратором. Черновик сохранён; обновите данные или отмените изменения.')
  const review = page.getByRole('region', { name: 'Сравнение конфликтующих изменений' })
  await expect(review).toBeVisible()
  await expect(page.locator('.role-policy-actions')).toHaveCount(0)
  await expect(create).toBeChecked()
  await review.getByRole('button', { name: 'Проверено — применить моё изменение' }).click()
  await expect(page.locator('.admin-status')).toHaveText('Разрешения участников сохранены.')
  expect(writes).toBe(3)
  await expect(page.locator('.role-policy-actions .action-button--primary')).toHaveCount(1)
})

test('the migrated role actions keep qualifying edges and a whole ring at desktop and 393x852/200%', async ({ page }) => {
  await page.route('**/api/v1/admin/roles**', route => route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) }))
  await mountRoleShell(page)
  // Reduced motion measures settled colors; the 120ms surface transition would race the fixture's immediate capture.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  const save = page.locator('.role-policy-actions .action-button--primary')
  await assertEdgeContract(save, page, 'role-save')
  await assertEdgeContract(page.locator('.role-policy-actions .action-button--secondary').first(), page, 'role-defaults')
  await page.setViewportSize({ width: 393, height: 852 }); await page.evaluate(() => { document.documentElement.style.fontSize = '32px' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no horizontal overflow at 393x852/200%').toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => { const panel = document.querySelector('.admin-panel')!; return panel.scrollWidth - panel.clientWidth }), 'the real admin scroller keeps no horizontal excess').toBeLessThanOrEqual(1)
  expect(await save.evaluate(element => { const box = element.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(element); return [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) }), 'the visible label stays inside the control box at 200%').toBe(true)
  // A fresh mobile mount with the walk starting outside the sticky bar is the deterministic keyboard-focus geometry.
  await mountRoleShell(page, { width: 393, height: 852, scale: 2 }); await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  await tabTo(page, save, 'role-ring'); await assertRingFullyVisible(save, 'role-ring-393x852-200')
})