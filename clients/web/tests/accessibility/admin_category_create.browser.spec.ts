import { expect, test, type Page } from '@playwright/test'
import { assertLabelParity } from './guild_settings_fixture'
import { createFormOf, createSubmitOf, createdCategoryBody, errorOf, mountCategoryShell, nameInputOf, statusOf } from './admin_category_create_fixture'

// U05 shared action contract on the real admin category-create trigger: the native submit renders
// through the shared primary ActionButton with the busy pair 'Создаём…' over 'Создать раздел',
// while the category order and delete migrated in the following packets. The
// distinct creating gate is the admission authority: synchronous duplicate native submits and a
// rendered-busy click never re-issue the held command; siblings stay disabled but never busy;
// the 503 keeps the draft with
// the alert focused and the explicit retry sends the exact {name} body, clears the draft and
// selects the created category through the unchanged parent @changed flow.

const renameSubmit = (page: Page) => page.getByRole('button', { name: 'Переименовать раздел', exact: true })
const deleteButton = (page: Page) => page.getByRole('button', { name: 'Удалить пустой раздел', exact: true })
const moveDown = (page: Page) => page.getByRole('button', { name: 'Переместить раздел «Общее» ниже', exact: true })

test('the category create submit is a shared primary action button while delete is the shared destructive', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/categories**', async route => {
    bodies.push(route.request().postDataJSON())
    await route.fulfill({ status: 200, contentType: 'application/json', body: createdCategoryBody })
  })
  await mountCategoryShell(page)
  const submit = createSubmitOf(page)
  await expect(submit).toHaveCount(1)
  await expect(submit).toHaveAttribute('type', 'submit')
  await assertLabelParity(submit, 'create')
  await expect(page.locator('.admin-category-controls').getByRole('button', { name: 'Создать раздел', exact: true })).toBeVisible()
  await expect(createFormOf(page).locator('button:not(.action-button)')).toHaveCount(0)
  for (const sibling of [renameSubmit(page), deleteButton(page)]) await expect(sibling).toBeVisible()
  expect(await page.locator('.admin-category-order button').evaluateAll(elements => elements.every(element => element.classList.contains('action-button--secondary'))), 'order controls are the shared secondary').toBe(true)
  expect(await renameSubmit(page).evaluate(element => element.classList.contains('action-button--primary')), 'rename is the shared primary').toBe(true)
  expect(await deleteButton(page).evaluate(element => element.classList.contains('action-button--destructive')), 'delete is the shared destructive').toBe(true)
  await nameInputOf(page).fill('Первый раздел')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0], 'the idle native submit sends the exact body').toEqual({ name: 'Первый раздел' })
  await expect(nameInputOf(page)).toHaveValue('')
})

test('one held create admits a single POST, keeps siblings truthful and retries the exact body after 503', async ({ page }) => {
  let posts = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  let beginHeld!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const heldStarted = new Promise<void>(resolve => { beginHeld = resolve })
  await page.route('**/api/v1/admin/categories**', async route => {
    posts++
    bodies.push(route.request().postDataJSON())
    if (posts === 1) { beginHeld(); await held; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Fixture HTTP 503' } }) }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: createdCategoryBody })
  })
  await mountCategoryShell(page)
  const submit = createSubmitOf(page), name = nameInputOf(page)
  await expect(renameSubmit(page)).toBeEnabled()
  await expect(moveDown(page)).toBeEnabled()
  await name.fill('Новый черновик')
  const idle = await submit.boundingBox()
  await submit.click()
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(submit).toBeDisabled()
  await expect(page.locator('.admin-category-controls').getByRole('button', { name: 'Создаём…', exact: true })).toBeVisible()
  const heldBox = await submit.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held create keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - heldBox!.height), 'the held create keeps its height').toBeLessThanOrEqual(1)
  await expect(name).toBeDisabled()
  await expect(renameSubmit(page)).toBeDisabled()
  await expect(moveDown(page)).toBeDisabled()
  for (const sibling of [renameSubmit(page), deleteButton(page), moveDown(page)]) await expect(sibling).not.toHaveAttribute('aria-busy', 'true')
  await heldStarted
  // Synchronous duplicate native submits land in one task: the creating gate rejects both extras.
  await createFormOf(page).evaluate(form => { form.requestSubmit(); form.requestSubmit() })
  expect(posts, 'synchronous duplicate submits never re-issue the held create').toBe(1)
  await submit.dispatchEvent('click')
  expect(posts, 'the rendered busy gate never re-issues the held create').toBe(1)
  release()
  await expect(errorOf(page)).toContainText('Fixture HTTP 503')
  await expect(errorOf(page)).toBeFocused()
  await expect(name).toHaveValue('Новый черновик')
  await expect(submit).toBeEnabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  await submit.click()
  await expect.poll(() => posts).toBe(2)
  expect(bodies[1], 'the explicit retry sends the exact body').toEqual({ name: 'Новый черновик' })
  await expect(name).toHaveValue('')
  await expect(statusOf(page)).toHaveText('Раздел создан. Обновляем список.')
  await expect(statusOf(page)).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Созданный раздел', exact: true })).toBeVisible()
})