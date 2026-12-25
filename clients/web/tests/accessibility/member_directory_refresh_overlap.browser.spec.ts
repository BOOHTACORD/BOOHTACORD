import { expect, test } from '@playwright/test'
import { accountsBody, desktopMenuSave, memberAccount, mountMemberShell, openDesktopMenu } from './member_save_fixture'

// The overlap ownership of the held explicit refresh: a completed independent Save and its
// mandatory post-mutation GET readback must not re-enable the header while the explicit refresh's
// own GET is still pending — the control stays aria-busy AND natively disabled, dispatches cannot
// cause a fourth GET, and focus may stay on an unrelated search when the held read finishes.

test('a completed independent save readback keeps the held explicit refresh header busy and disabled', async ({ page }) => {
  let reads = 0, patches = 0, release!: () => void
  let role: 'MEMBER' | 'ADMINISTRATOR' = 'MEMBER'
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/accounts**', async route => {
    const request = route.request()
    if (request.method() === 'GET') {
      reads++
      if (reads === 2) await held
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountsBody([memberAccount({ role })]) })
      return
    }
    patches++
    role = 'ADMINISTRATOR'
    await route.fulfill({ status: 200, body: '' })
  })
  await mountMemberShell(page)
  const refresh = page.locator('.admin-section-heading button.action-button--secondary')
  const search = page.getByPlaceholder('Поиск по имени или логину')
  await refresh.click()
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  // The independent save runs while the explicit refresh GET is held; its readback is the third GET.
  await openDesktopMenu(page)
  const save = desktopMenuSave(page)
  const roleSelect = page.locator('.admin-account-actions-menu').getByLabel('Роль: member', { exact: true })
  await roleSelect.selectOption('ADMINISTRATOR')
  await save.click()
  await expect(page.locator('.admin-directory .admin-status')).toHaveText('Права аккаунта member сохранены.')
  expect(reads, 'the mandatory readback issued the third GET').toBe(3)
  // The readback finished while the explicit refresh is still held: the header keeps its busy
  // identity and its native disabled gate; dispatches cannot cause a fourth GET.
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await refresh.evaluate(element => element.click())
  await refresh.dispatchEvent('click')
  expect(reads, 'dispatch attempts cannot cause a fourth GET').toBe(3)
  expect(patches, 'the independent save issued exactly one PATCH').toBe(1)
  // Focus may stay on an unrelated control when the held read finishes; nothing is stolen back.
  await search.focus()
  release()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  await expect(refresh).toBeEnabled()
  await expect(search).toBeFocused()
  await expect(roleSelect).toHaveValue('ADMINISTRATOR')
  expect(reads).toBe(3)
  expect(patches).toBe(1)
})