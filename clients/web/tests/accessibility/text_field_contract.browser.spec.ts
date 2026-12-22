import { expect, test } from '@playwright/test'
import { mountCreateForm, openCreateDialog } from './text_field_fixture'

test('production name input keeps label, native attrs and error association stable', async ({ page }) => {
  await page.route('**/api/v1/categories', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'QA unavailable' } }) }))
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await expect(input).toHaveAttribute('maxlength', '80')
  await expect(input).toHaveAttribute('required', '')
  const identity = await input.evaluate(element => ({ id: element.id, type: element.type }))
  expect(identity.id).not.toBe('')
  expect(identity.type).toBe('text')
  expect(await dialog.getByRole('alert').count()).toBe(0)
  await input.fill('QA contract')
  await input.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('Сервис временно не отвечает')
  const associated = await input.evaluate(element => {
    const describedBy = element.getAttribute('aria-describedby') ?? ''
    return {
      invalid: element.getAttribute('aria-invalid'),
      describedBy,
      describedByExists: describedBy !== '' && document.getElementById(describedBy) !== null,
      labelFor: element.labels?.[0]?.getAttribute('for') ?? null,
    }
  })
  expect(associated.invalid).toBe('true')
  expect(associated.describedByExists).toBe(true)
  expect(associated.labelFor).toBe(identity.id)
  expect(await dialog.getByRole('alert').count()).toBe(1)
  const stable = await input.evaluate(element => element.id)
  await input.fill('QA contract fixed')
  expect(await input.evaluate(element => element.id)).toBe(stable)
  expect(await dialog.getByRole('alert').count()).toBe(0)
})

test('pending disables the name input with a distinguishable disabled state', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/categories', async route => {
    await held
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: '11111111-1111-4111-8111-111111111111', topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-2', state: 'ACTIVE' } }) })
  })
  await mountCreateForm(page)
  const dialog = await openCreateDialog(page, 'section')
  const input = dialog.getByLabel('Название раздела')
  await input.fill('QA pending disabled')
  await input.press('Enter')
  await expect(input).toBeDisabled()
  const disabled = await input.evaluate(element => {
    const style = getComputedStyle(element)
    return { cursor: style.cursor, color: style.color, background: style.backgroundColor }
  })
  expect(disabled.cursor).toBe('not-allowed')
  expect(disabled.color).not.toBe('rgb(244, 245, 250)')
  release()
})

test('shared TextField keeps unique ids, helper/error associations, readonly and the public focus handle', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: TextField } = await import('/src/shared/text_field/TextField.vue')
    const qa = window as unknown as { __focusFirst: () => void }
    const first = ref<{ focus: () => void } | null>(null)
    document.body.innerHTML = '<div id="mount"></div>'
    qa.__focusFirst = () => first.value?.focus()
    createApp({
      render: () => h('form', { onSubmit: (event: Event) => event.preventDefault() }, [
        h(TextField, { ref: first, modelValue: 'Первый', label: 'Первое поле', helper: 'Пояснение первого поля', name: 'first-field', autocomplete: 'off', maxlength: 40 }),
        h(TextField, { modelValue: '', label: 'Второе поле', error: 'Ошибка второго поля', readonly: true }),
      ]),
    }).mount('#mount')
  })
  const first = page.getByLabel('Первое поле')
  const second = page.getByLabel('Второе поле')
  await expect(first).toHaveAttribute('name', 'first-field')
  await expect(first).toHaveAttribute('autocomplete', 'off')
  await expect(first).toHaveAttribute('maxlength', '40')
  await expect(second).toHaveAttribute('readonly', '')
  const ids = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input'))
    const describedText = inputs.map(input => (input.getAttribute('aria-describedby') ?? '')
      .split(' ').filter(Boolean).map(id => document.getElementById(id)?.textContent ?? '<missing>').join(' '))
    return { inputIds: inputs.map(input => input.id), describedText }
  })
  expect(ids.inputIds[0]).not.toBe('')
  expect(ids.inputIds[0]).not.toBe(ids.inputIds[1])
  expect(ids.describedText[0]).toContain('Пояснение первого поля')
  expect(ids.describedText[1]).toContain('Ошибка второго поля')
  expect(ids.describedText[0]).not.toBe(ids.describedText[1])
  expect(await page.getByRole('alert').count()).toBe(1)
  await expect(second).toHaveAttribute('aria-invalid', 'true')
  await expect(first).not.toHaveAttribute('aria-invalid', 'true')
  await second.click()
  await page.keyboard.type('Secret')
  await expect(second).toHaveValue('')
  await page.evaluate(() => (window as unknown as { __focusFirst: () => void }).__focusFirst())
  await expect(first).toBeFocused()
})