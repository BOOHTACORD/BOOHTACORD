import { expect, test, type Page } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { errorOf, mountCategoryShell, renameFormOf, renameInputOf, renamedCategoryName, renameSubmitOf, serverMovedName, statusOf } from './admin_category_create_fixture'

// U05 shared action contract on the real category-rename trigger: the rename submit renders through the shared primary
// ActionButton ('Переименовываем…' over 'Переименовать раздел') while the order and delete migrated in the following packets. The owner wrapper is the
// synchronous admission authority — a synthetic submit during a pending create/delete/move or refresh is rejected without
// a PATCH, the busy flag marks only an admitted valid PATCH, and the 503/409 draft, focus and expected_revision stay unchanged.

const holdGate = () => {
  let fire!: () => void; let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve }), started = new Promise<void>(resolve => { fire = resolve })
  return { held, started, fire, release }
}
const orderButtons = (page: Page) => page.locator('.admin-category-order button')
const deleteButton = (page: Page) => page.getByRole('button', { name: 'Удалить пустой раздел', exact: true })
const createForm = (page: Page) => page.locator('.admin-category-controls > form:first-of-type')
const createSubmit = (page: Page) => createForm(page).locator('.action-button--primary')
const heading = (page: Page) => page.locator('.admin-topology-inspector > header > h3')

test('the category rename submit is a shared primary action button while delete is the shared destructive', async ({ page }) => {
  await mountCategoryShell(page)
  const submit = renameSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'rename')
  await expect(page.locator('.admin-category-controls').getByRole('button', { name: 'Переименовать раздел', exact: true })).toBeVisible()
  expect(await submit.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
  await expect(renameInputOf(page)).toHaveValue('Общее')
  expect(await orderButtons(page).evaluateAll(elements => elements.every(element => element.classList.contains('action-button--secondary'))), 'order controls are the shared secondary').toBe(true)
  expect(await deleteButton(page).evaluate(element => element.classList.contains('action-button--destructive')), 'delete is the shared destructive').toBe(true)
  await expect(createForm(page).locator('button:not(.action-button)')).toHaveCount(0)
})

test('one held rename admits a single PATCH, keeps the 503 draft focused and retries with a fresh revision after 409', async ({ page }) => {
  let patches = 0
  const bodies: Array<Record<string, unknown>> = []
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/cat-a', async route => {
    patches++
    bodies.push(route.request().postDataJSON())
    if (patches === 1) { gate.fire(); await gate.held; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Fixture HTTP 503' } }) }); return }
    if (patches === 2) { await route.fulfill({ status: 409, contentType: 'application/json', body: '' }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'cat-a', name: renamedCategoryName, revision: 9 }) })
  })
  await mountCategoryShell(page, { revision: 7, readback: true })
  const submit = renameSubmitOf(page), input = renameInputOf(page)
  await input.fill(renamedCategoryName)
  const idle = await submit.boundingBox()
  await submit.click()
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(page.locator('.admin-category-controls').getByRole('button', { name: 'Переименовываем…', exact: true })).toBeVisible()
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held rename keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held rename keeps its height').toBeLessThanOrEqual(1)
  await expect(input).toBeDisabled()
  await expect(createSubmit(page)).toBeDisabled()
  await expect(createSubmit(page)).not.toHaveAttribute('aria-busy', 'true')
  await expect(deleteButton(page)).toBeDisabled()
  await expect(orderButtons(page).first()).toBeDisabled()
  await gate.started
  await renameFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(patches, 'synchronous duplicate submits never re-issue the held rename').toBe(1)
  await submit.dispatchEvent('click')
  expect(patches, 'the rendered busy gate never re-issue the held rename').toBe(1)
  gate.release()
  await expect(errorOf(page)).toHaveText('Не удалось изменить разделы (503).')
  await expect(errorOf(page)).toBeFocused()
  await expect(input).toHaveValue(renamedCategoryName)
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  await submit.click()
  await expect(errorOf(page)).toContainText('Разделы изменились')
  await expect(heading(page)).toHaveText(serverMovedName)
  await expect(input).toHaveValue(renamedCategoryName)
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(statusOf(page)).toHaveText('Раздел переименован. Обновляем список.')
  await expect(statusOf(page)).toBeFocused()
  expect(bodies, 'the retries carry the fresh revision after the parent readback').toEqual([{ name: renamedCategoryName, expected_revision: 7 }, { name: renamedCategoryName, expected_revision: 7 }, { name: renamedCategoryName, expected_revision: 8 }])
  await expect(heading(page)).toHaveText(renamedCategoryName)
})

test('a rename submit is rejected while the separate category creation is held', async ({ page }) => {
  let posts = 0, patches = 0
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories', async route => { posts++; gate.fire(); await gate.held; await route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories/cat-a', async route => { patches++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryShell(page)
  await page.locator('input[name="category-name"]').fill('Новый')
  await renameInputOf(page).fill(renamedCategoryName)
  await createSubmit(page).click()
  await gate.started
  await expect(renameSubmitOf(page)).toBeDisabled()
  await renameFormOf(page).evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(patches, 'the guarded wrapper never issues a rename PATCH while a create is held').toBe(0)
  expect(posts).toBe(1)
  gate.release()
  await expect(createSubmit(page)).toBeEnabled()
})

test('a create submit is rejected while the rename is held', async ({ page }) => {
  let posts = 0, patches = 0
  const gate = holdGate()
  await page.route('**/api/v1/admin/categories/cat-a', async route => { patches++; gate.fire(); await gate.held; await route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await page.route('**/api/v1/admin/categories', async route => { posts++; return route.fulfill({ status: 503, contentType: 'application/json', body: '' }) })
  await mountCategoryShell(page)
  await renameInputOf(page).fill(renamedCategoryName)
  await renameSubmitOf(page).click()
  await gate.started
  await expect(createSubmit(page)).toBeDisabled()
  await createForm(page).evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(posts, 'the shared busy gate never issues a create POST while a rename is held').toBe(0)
  expect(patches).toBe(1)
  gate.release()
  await expect(renameSubmitOf(page)).toBeEnabled()
})