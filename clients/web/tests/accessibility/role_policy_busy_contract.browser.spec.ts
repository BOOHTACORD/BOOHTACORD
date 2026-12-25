import { expect, test } from '@playwright/test'
import { mountRoleShell, rolePageBody } from './role_policy_shell_fixture'

// U05 shared busy contract on the real admin shell: the in-flight Save and Refresh announce
// aria-busy while the native disabled gate and the owner status line carry the pending state, the
// control box never moves, a held command cannot be re-issued, the accessible name stays stable and
// reset/cancel stay disabled but un-busy while a conflicting action runs.

test('the held save and refresh announce aria-busy once while the owner status carries the pending state', async ({ page }) => {
  let reads = 0
  let writes = 0
  let releasePut!: () => void
  let releaseGet!: () => void
  const heldPut = new Promise<void>(resolve => { releasePut = resolve })
  const heldGet = new Promise<void>(resolve => { releaseGet = resolve })
  await page.route('**/api/v1/admin/roles**', async route => {
    if (route.request().method() === 'GET') {
      reads++
      if (reads === 2) await heldGet
      await route.fulfill({ status: 200, contentType: 'application/json', body: rolePageBody(false) })
      return
    }
    writes++
    if (writes === 1) await heldPut
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Сервис временно недоступен.' } }) })
  })
  await mountRoleShell(page, { width: 1440, height: 900 })
  const save = page.locator('.role-policy-actions .action-button--primary')
  const refresh = page.locator('.admin-section-heading .action-button--secondary')
  await page.getByRole('checkbox', { name: 'Создавать текстовые каналы' }).check()
  const idleSave = await save.boundingBox()
  await save.click()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible()
  const heldSave = await save.boundingBox()
  expect(Math.abs(idleSave!.width - heldSave!.width), 'the held save keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idleSave!.height - heldSave!.height), 'the held save keeps its height').toBeLessThanOrEqual(1)
  await expect(page.locator('.role-policy-status')).toHaveText('Сохраняем…')
  const reset = page.getByRole('button', { name: 'По умолчанию', exact: true })
  const cancel = page.getByRole('button', { name: 'Отменить', exact: true })
  await expect(reset).toBeDisabled()
  await expect(cancel).toBeDisabled()
  await expect(reset).not.toHaveAttribute('aria-busy', 'true')
  await expect(cancel).not.toHaveAttribute('aria-busy', 'true')
  await save.dispatchEvent('click')
  expect(writes, 'one held mutation is never re-issued').toBe(1)
  releasePut()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(save).toBeEnabled()
  await expect(save).not.toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('.role-policy-status')).toHaveText('Есть несохранённые изменения')
  const idleRefresh = await refresh.boundingBox()
  await refresh.click()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Обновить', exact: true })).toBeVisible()
  const heldRefresh = await refresh.boundingBox()
  expect(Math.abs(idleRefresh!.width - heldRefresh!.width), 'the held refresh keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idleRefresh!.height - heldRefresh!.height), 'the held refresh keeps its height').toBeLessThanOrEqual(1)
  const readsBeforeDispatch = reads
  await refresh.dispatchEvent('click')
  expect(reads, 'one held refresh is never re-issued').toBe(readsBeforeDispatch)
  releaseGet()
  await expect(refresh).toBeEnabled()
  await expect(refresh).not.toHaveAttribute('aria-busy', 'true')
  await expect(page.getByRole('checkbox', { name: 'Создавать текстовые каналы' })).toBeChecked()
})