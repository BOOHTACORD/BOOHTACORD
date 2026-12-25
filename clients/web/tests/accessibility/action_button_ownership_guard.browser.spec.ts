import { expect, test } from '@playwright/test'
import { mountAdminTopology, selectTextChannel } from './action_button_fixture'

// One-command ownership and the component busy guard: the admin destructive form never mutates
// before the shared confirmation and mutates exactly once after it, and the ActionButton busy
// gate consumes busy clicks without disabling the control or hiding its focus ring.

test('the actual admin destructive form owns one mutation and hands off to the shared confirmation', async ({ page }) => {
  let mutations = 0
  await page.route('**/api/v1/**', async route => {
    if (route.request().method() !== 'GET') mutations++
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await mountAdminTopology(page)
  await selectTextChannel(page)
  const submit = page.locator('.admin-topology-danger .admin-topology-form > button[type=submit]')
  await expect(submit).toHaveClass(/action-button--destructive/)
  await expect(submit).toHaveAttribute('type', 'submit')
  await submit.click()
  const dialog = page.getByRole('dialog', { name: 'Подтверждение архивации' })
  await expect(dialog).toBeVisible()
  expect(mutations, 'the form never mutates before confirmation').toBe(0)
  const confirm = dialog.getByRole('button', { name: 'Архивировать канал', exact: true })
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true })
  await expect(confirm).toHaveClass(/action-button--destructive/)
  await expect(cancel).toHaveClass(/action-button--secondary/)
  await cancel.click()
  await expect(dialog).toBeHidden()
  expect(mutations, 'cancelling mutates nothing').toBe(0)
  await submit.click()
  await expect(dialog).toBeVisible()
  await confirm.click()
  await expect(dialog).toBeHidden()
  expect(mutations, 'one confirmed command mutates once').toBe(1)
})

test('the ActionButton busy guard blocks duplicate commands without disabling the control', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: ActionButton } = await import('/src/shared/action_button/ActionButton.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const busy = ref(true)
    let clicks = 0
    Object.assign(window, { __qaGuard: { setBusy: (value: boolean) => { busy.value = value }, clicks: () => clicks } })
    createApp({ render: () => h(ActionButton, { variant: 'secondary', busy: busy.value, label: 'Проверить команду', onClick: () => { clicks++ } }) }).mount('#mount')
  })
  const button = page.getByRole('button', { name: 'Проверить команду', exact: true })
  await expect(button).toHaveAttribute('type', 'button')
  await expect(button).toHaveAttribute('aria-busy', 'true')
  await expect(button).toBeEnabled()
  await button.dispatchEvent('click')
  expect(await page.evaluate(() => (window as unknown as { __qaGuard: { clicks: () => number } }).__qaGuard.clicks()), 'busy blocks the command').toBe(0)
  await page.evaluate(() => (window as unknown as { __qaGuard: { setBusy: (value: boolean) => void } }).__qaGuard.setBusy(false))
  expect(await button.getAttribute('aria-busy')).toBeNull()
  await button.dispatchEvent('click')
  expect(await page.evaluate(() => (window as unknown as { __qaGuard: { clicks: () => number } }).__qaGuard.clicks()), 'idle lets the command through').toBe(1)
})