import { expect, test } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { createSubmitOf, errorOf, renameSubmitOf, statusOf } from './admin_category_create_fixture'
import { cancelButtonOf, confirmButtonOf, confirmDialogOf, deleteButtonOf, inspectorHeadingOf, mountCategoryDeleteShell, treeCategoryButtonOf } from './admin_category_delete_fixture'

// U05 shared action contract on the real category-delete trigger: the destructive native button renders
// through the shared destructive ActionButton ('Удаляем…' over 'Удалить пустой раздел') with the native
// disabled gates unchanged. The owner-local delete command owns the synchronous confirmation admission: one
// ask per admitted activation, duplicates ignored, no API during the dialog and no false busy until the
// explicit Confirm; the admitted DELETE is busy-truthful, carries the confirmed expected_revision and
// retries 503 only on the explicit second confirmation. The stale-invalidation ownership cases live in
// admin_category_delete_ownership.browser.spec.ts.

const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}

test('the category delete trigger is the shared destructive action with the native gates', async ({ page }) => {
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page)
  await expect(opener).toHaveCount(1)
  await expect(opener).toHaveAttribute('type', 'button')
  await assertLabelParity(opener, 'category-delete')
  expect(await opener.evaluate(element => element.classList.contains('action-button--destructive')), 'the delete control is the shared destructive').toBe(true)
  expect(await opener.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
  await expect(opener).not.toHaveAttribute('aria-busy', 'true')
  await expect(opener).toBeEnabled()
  await treeCategoryButtonOf(page, 'Другой раздел').click()
  await expect(inspectorHeadingOf(page)).toHaveText('Другой раздел')
  await expect(opener, 'the non-empty selected category keeps the native disabled gate').toBeDisabled()
  await treeCategoryButtonOf(page, 'Пустой раздел').click()
  await expect(opener).toBeEnabled()
})

test('one ask per admitted activation, no API during the dialog, cancel and Esc return focus', async ({ page }) => {
  let mutations = 0
  await page.route('**/api/v1/**', async route => { if (route.request().method() !== 'GET') mutations++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  await opener.focus()
  await opener.evaluate(element => { element.click(); element.click() })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Пустой раздел')
  expect(mutations, 'the dialog never issues an API call before the explicit Confirm').toBe(0)
  await expect(opener, 'no control renders busy before the explicit Confirm').not.toHaveAttribute('aria-busy', 'true')
  await expect(opener).toBeEnabled()
  await expect(cancelButtonOf(page)).toBeFocused()
  await cancelButtonOf(page).click()
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
  expect(mutations).toBe(0)
  await opener.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
  expect(mutations, 'cancel and Esc never issue a DELETE').toBe(0)
})

test('one admitted held DELETE survives the duplicate dispatch and retries 503 explicitly', async ({ page }) => {
  let requests = 0
  const revisions: string[] = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/qa-empty?*', async route => {
    requests++
    revisions.push(new URL(route.request().url()).searchParams.get('expected_revision') ?? '')
    if (requests === 1) { gate.fire(); await gate.held; return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Fixture HTTP 503' } }) }) }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'qa-empty', revision: 8 }) })
  })
  await mountCategoryDeleteShell(page)
  const opener = deleteButtonOf(page), dialog = confirmDialogOf(page)
  const idle = await opener.boundingBox()
  await opener.click()
  await expect(dialog).toBeVisible()
  await confirmButtonOf(page).click()
  await gate.started
  await expect(dialog).toBeHidden()
  await expect(opener).toBeDisabled()
  await expect(opener).toHaveAttribute('aria-busy', 'true')
  await expect(opener).toContainText(/Удаляем/)
  const heldBox = await opener.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held delete keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held delete keeps its height').toBeLessThanOrEqual(1)
  await expect(createSubmitOf(page)).toBeDisabled()
  await expect(createSubmitOf(page)).not.toHaveAttribute('aria-busy', 'true')
  await expect(renameSubmitOf(page)).toBeDisabled()
  await expect(renameSubmitOf(page)).not.toHaveAttribute('aria-busy', 'true')
  await opener.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(requests, 'the duplicate dispatch never re-issues the held DELETE').toBe(1)
  gate.release()
  await expect(errorOf(page)).toContainText('Fixture HTTP 503')
  await expect(errorOf(page)).toBeFocused()
  await expect(opener).toBeEnabled()
  await expect(opener).not.toHaveAttribute('aria-busy', 'true')
  await opener.click()
  await expect(dialog).toBeVisible()
  await confirmButtonOf(page).click()
  await expect(statusOf(page)).toHaveText('Пустой раздел удалён. Обновляем список.')
  await expect(statusOf(page)).toBeFocused()
  expect(requests, 'the explicit retry admits exactly one more DELETE').toBe(2)
  expect(revisions, 'both DELETEs carry the confirmed expected_revision').toEqual(['7', '7'])
  await expect(inspectorHeadingOf(page)).toHaveText('Другой раздел')
})