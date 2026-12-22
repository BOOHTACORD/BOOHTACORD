import { expect, test } from '@playwright/test'
import { captureBodies, mountCreateForm, openCreateDialog } from './text_field_fixture'

const success = { status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: '11111111-1111-4111-8111-111111111111', topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-2', state: 'ACTIVE' } }) }

test('native typing reaches the server verbatim, including spaces and punctuation', async ({ page }) => {
  await page.route('**/api/v1/categories', route => route.fulfill(success))
  const captured = captureBodies(page)
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  const name = 'QA «Раздел» — общий 123'
  await input.pressSequentially(name, { delay: 5 })
  await expect(input).toHaveValue(name)
  await input.press('Enter')
  const [body] = await captured.wait()
  expect(JSON.parse(body!).name).toBe(name)
  await expect(dialog).toBeHidden()
})

test('IME composition commits the final text without losing or duplicating characters', async ({ page }) => {
  await page.route('**/api/v1/categories', route => route.fulfill(success))
  const captured = captureBodies(page)
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.evaluate(element => {
    const target = element as HTMLInputElement
    target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    for (const intermediate of ['к', 'кан', 'канал']) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(target, intermediate)
      target.dispatchEvent(new InputEvent('input', { bubbles: true, data: intermediate, isComposing: true }))
    }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(target, 'Канал')
    target.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'Канал' }))
    target.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Канал' }))
  })
  await expect(input).toHaveValue('Канал')
  await input.press('Enter')
  const [body] = await captured.wait()
  expect(JSON.parse(body!).name).toBe('Канал')
})

test('Enter while pending never dispatches a second mutation', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  let posts = 0
  await page.route('**/api/v1/categories', async route => {
    posts++
    await held
    await route.fulfill(success)
  })
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA double Enter')
  await input.press('Enter')
  await expect(input).toBeDisabled()
  await dialog.evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  await page.keyboard.press('Enter')
  release()
  await expect(dialog).toBeHidden()
  expect(posts).toBe(1)
})

test('correcting the name clears the error and the retry carries the corrected draft', async ({ page }) => {
  let attempt = 0
  await page.route('**/api/v1/categories', route => {
    attempt++
    return route.fulfill(attempt === 1
      ? { status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) }
      : success)
  })
  const captured = captureBodies(page)
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA retry draft')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Сервис временно не отвечает')
  await input.fill('QA retry draft corrected')
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await input.press('Enter')
  const bodies = await captured.wait(2)
  expect(JSON.parse(bodies[1]!).name).toBe('QA retry draft corrected')
  await expect(dialog).toBeHidden()
})