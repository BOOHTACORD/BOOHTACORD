import { expect, test, type Page } from '@playwright/test'
import { busyStateOf, dangerRetryOf, dangerSubmitOf, holdGate, mountDestructiveReadback, serverTopology, visibleLabelOf, hasSharedClassOf } from './admin_destructive_readback_fixture'

// Issue #952 packet-3e9 (TEXT archive): the explicit «Повторить обновление списка» retry joins the
// accepted shared readback admission. After the archive 409 and its failed automatic read, the
// retry is a shared secondary ActionButton with the reserved «Обновляем…» pair; during a held
// explicit GET it is disabled and truthfully busy, the same-task duplicate is refused (no tail
// read), and a successful revision-8 readback of the same channel removes the retry and hands the
// focus to the enabled archive trigger instead of leaving it on the body.

async function confirmArchive(page: Page): Promise<void> {
  await dangerSubmitOf(page).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Архивировать канал', exact: true }).click()
}

const doubleClickRetry = (page: Page) => page.evaluate(() => {
  const retry = document.querySelector('.admin-topology-danger form.admin-topology-form > button[type="button"]')!
  retry.click(); retry.click()
})

test('the archive retry is a held shared control and refuses the same-task duplicate', async ({ page }) => {
  let reads = 0
  const gate = holdGate()
  await page.route('**/api/v1/admin/channels/*', route => route.fulfill({ status: 409, body: '' }))
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { await route.fulfill({ status: 503, body: '' }); return }
    gate.fire(); await gate.held
    await route.fulfill({ status: 503, body: '' })
  })
  await mountDestructiveReadback(page, { kind: 'TEXT' })
  await confirmArchive(page)
  const retry = dangerRetryOf(page)
  await expect(retry).toBeVisible()
  expect(await hasSharedClassOf(retry), 'the retry renders through the shared secondary ActionButton').toBe(true)
  expect(await visibleLabelOf(retry), 'the idle retry reserves its label').toBe('Повторить обновление списка')
  await retry.focus()
  await doubleClickRetry(page)
  await gate.started
  expect(reads, 'the admitted explicit GET is the only new read').toBe(2)
  expect(await busyStateOf(retry), 'the held GET holds the retry disabled and busy').toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(retry), 'the busy retry swaps to the reserved label').toBe('Обновляем…')
  gate.release()
  await expect(retry).toBeEnabled()
  await page.waitForTimeout(150)
  expect(reads, 'the refused same-task duplicate never queues a tail read').toBe(2)
})

test('a successful revision-8 archive readback removes the retry and focuses the archive trigger', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/admin/channels/*', route => route.fulfill({ status: 409, body: '' }))
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { await route.fulfill({ status: 503, body: '' }); return }
    await route.fulfill({ json: serverTopology(8, 'TEXT') })
  })
  await mountDestructiveReadback(page, { kind: 'TEXT' })
  await confirmArchive(page)
  const retry = dangerRetryOf(page)
  await expect(retry).toBeVisible()
  await retry.focus()
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(dangerSubmitOf(page)).toBeFocused()
  expect(reads, 'the family issues exactly two GETs').toBe(2)
})