import { expect, test } from '@playwright/test'

test('external aria-describedby merges with the generated helper and error ids and survives a dynamic id and error removal', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: TextField } = await import('/src/shared/text_field/TextField.vue')
    const qa = window as unknown as { __setFieldId: (id: string) => void; __clearError: () => void }
    const fieldId = ref('described-initial')
    const value = ref('')
    const error = ref<string | undefined>('Own error')
    document.body.innerHTML = '<p id="external-description">External description</p><div id="mount"></div>'
    qa.__setFieldId = (next: string) => { fieldId.value = next }
    qa.__clearError = () => { error.value = undefined }
    createApp({
      render: () => h(TextField, {
        id: fieldId.value,
        label: 'External description field',
        helper: 'Own help',
        error: error.value,
        'aria-describedby': 'external-description',
        'aria-invalid': 'false',
        modelValue: value.value,
        'onUpdate:modelValue': (next: string) => { value.value = next },
      }),
    }).mount('#mount')
  })
  const field = page.getByLabel('External description field', { exact: true })
  const describedTexts = () => field.evaluate(element => (element.getAttribute('aria-describedby') ?? '')
    .split(/\s+/).filter(Boolean).map(id => document.getElementById(id)?.textContent ?? '<missing>'))
  await expect.poll(describedTexts).toEqual(expect.arrayContaining(['External description', 'Own help', 'Own error']))
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(await page.getByRole('alert').count()).toBe(1)
  await page.evaluate(() => (window as unknown as { __setFieldId: (id: string) => void }).__setFieldId('described-updated'))
  await expect(field).toHaveAttribute('id', 'described-updated')
  expect(await field.evaluate(element => element.labels?.[0]?.getAttribute('for') ?? null)).toBe('described-updated')
  await field.click()
  await expect(field).toBeFocused()
  await expect.poll(describedTexts).toEqual(expect.arrayContaining(['External description', 'Own help', 'Own error']))
  await page.evaluate(() => (window as unknown as { __clearError: () => void }).__clearError())
  await expect.poll(async () => (await describedTexts()).includes('Own error')).toBe(false)
  await expect.poll(describedTexts).toEqual(expect.arrayContaining(['External description', 'Own help']))
  await expect(field).not.toHaveAttribute('aria-invalid', 'true')
  expect(await page.getByRole('alert').count()).toBe(0)
})