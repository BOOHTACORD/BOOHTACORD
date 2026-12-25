import { expect, test } from '@playwright/test'
import { errorOf, statusOf } from './admin_category_create_fixture'
import { cancelButtonOf, confirmDialogOf, deleteButtonOf, inspectorHeadingOf, mountCategoryDeleteShell, treeCategoryButtonOf } from './admin_category_delete_fixture'

// The same-task invalidation race on the real shell: a tree switch (or the account switch) dispatched
// in the very task that activates the delete opener outruns AdminConfirmation.ask(), which opens its
// dialog only in the post-nextTick continuation — the target watcher's cancel() then reports false and
// the stale dialog would open and stay (the reproduced candidate defect: stillOpen true, zero DELETEs,
// the post-answer re-guard being the only thing keeping the mutation out). The owner-local invalidation
// latch defers a bounded cancel until the stale ask opens, so the dialog never survives the race, no
// DELETE escapes, the confirming guard is released and a later legitimate open/cancel still works.

test('a same-task selection switch closes the stale dialog before it can be confirmed', async ({ page }) => {
  let requests = 0
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => { requests++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.evaluate(element => {
    (element as HTMLButtonElement).click()
    const target = [...document.querySelectorAll<HTMLButtonElement>('.admin-topology-tree__category-button')].find(button => button.textContent?.includes('Другой раздел'))!
    target.click()
  })
  await expect(inspectorHeadingOf(page)).toHaveText('Другой раздел')
  await expect(dialog, 'the stale dialog never survives the same-task switch').toBeHidden()
  expect(requests, 'the raced confirmation never issues a DELETE').toBe(0)
  await expect(errorOf(page)).toBeHidden()
  await expect(statusOf(page)).toBeHidden()
  await treeCategoryButtonOf(page, 'Пустой раздел').click()
  await expect(opener).toBeEnabled()
  await opener.click()
  await expect(dialog).toBeVisible()
  await cancelButtonOf(page).click()
  await expect(dialog).toBeHidden()
  expect(requests, 'the later legitimate cancel never issues a DELETE').toBe(0)
})

test('a same-task account switch closes the stale dialog without a DELETE', async ({ page }) => {
  let requests = 0
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => { requests++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.evaluate(element => {
    (element as HTMLButtonElement).click()
    ;(window as Window & { __qaDeleteAccount: { change: () => void } }).__qaDeleteAccount.change()
  })
  await expect(dialog, 'the stale dialog never survives the same-task account switch').toBeHidden()
  expect(requests, 'the raced account switch never issues a DELETE').toBe(0)
  await expect(opener).toBeEnabled()
})