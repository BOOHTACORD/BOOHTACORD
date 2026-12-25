import { expect, test } from '@playwright/test'
import { errorOf, statusOf } from './admin_category_create_fixture'
import { cancelButtonOf, confirmButtonOf, confirmDialogOf, deleteButtonOf, inspectorHeadingOf, mountCategoryDeleteShell, treeCategoryButtonOf } from './admin_category_delete_fixture'

// The stale-invalidation ownership of the category-delete confirmation on the real shell: the target
// watcher and the post-answer re-guard close a pending confirmation when the selected category, the
// account, the category list, the revision or the eligibility changes, so zero DELETEs escape a stale
// confirmation — the reproduced baseline defect kept the dialog open and sent one DELETE of the stale
// original — while the account-change close and the sibling rejections during the confirming hold keep
// their preserved behavior. The lifecycle contract lives in admin_category_delete.browser.spec.ts.

test('a switched selection invalidates the confirmation and never issues a DELETE', async ({ page }) => {
  let requests = 0
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => { requests++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.click()
  await expect(dialog).toContainText('Пустой раздел')
  await treeCategoryButtonOf(page, 'Другой раздел').evaluate(element => (element as HTMLButtonElement).click())
  await expect(inspectorHeadingOf(page)).toHaveText('Другой раздел')
  const stillOpen = await dialog.isVisible()
  if (stillOpen) await confirmButtonOf(page).click()
  await page.waitForTimeout(100)
  expect(stillOpen, 'the selection switch closes the pending confirmation').toBe(false)
  expect(requests, 'the stale confirmation never issues a DELETE').toBe(0)
  await expect(errorOf(page)).toBeHidden()
  await expect(statusOf(page)).toBeHidden()
})

test('an account change closes the pending confirmation without a DELETE', async ({ page }) => {
  let requests = 0
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => { requests++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.click()
  await expect(dialog).toBeVisible()
  await page.evaluate(() => (window as Window & { __qaDeleteAccount: { change: () => void } }).__qaDeleteAccount.change())
  await expect(dialog).toBeHidden()
  expect(requests, 'the account switch never issues a DELETE').toBe(0)
  await expect(opener).toBeEnabled()
})

test('every sibling command is rejected while the delete confirmation is held', async ({ page }) => {
  let posts = 0, patches = 0, puts = 0, deletes = 0
  await page.route('**/api/v1/admin/categories', async route => { posts++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => { deletes++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories/qa-empty', async route => { patches++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories/order', async route => { puts++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.click()
  await expect(dialog).toBeVisible()
  await page.locator('.admin-category-controls > form:first-of-type').evaluate(form => form.requestSubmit())
  await page.locator('.admin-category-controls form.admin-topology-form--rename').evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await page.locator('.admin-category-order button').first().evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await opener.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect([posts, patches, puts, deletes], 'no sibling command and no duplicate opener escape the confirming guard').toEqual([0, 0, 0, 0])
  await expect(dialog).toBeVisible()
  await expect(opener).not.toHaveAttribute('aria-busy', 'true')
  await cancelButtonOf(page).click()
  await expect(dialog).toBeHidden()
})