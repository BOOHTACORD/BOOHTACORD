import { type Locator, type Page, expect, test } from '@playwright/test'
import { compareRefreshOf, comparisonOf, holdGate, mountRenameRefreshShell, renameInputOf, renameSubmitOf, serverTopology } from './admin_channel_rename_refresh_fixture'

// The reviewed rename apply lifecycle on the real store: a failed apply (503) keeps the review and
// the draft and returns the keyboard focus to the apply control that actually held it, the
// deliberate retry carries the exact next PATCH, the successful apply hands the focus through the
// actual async readback tail, and the held comparison GET disables both decisions — manual
// re-dispatch included — until the refreshed revision arms the next deliberate apply.

const applyOf = (page: Page): Locator => comparisonOf(page).locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })

test('the failed reviewed apply returns the focus and the deliberate retry carries the exact next PATCH', async ({ page }) => {
  const bodies: unknown[] = []
  let reads = 0
  const failing = holdGate(), retrying = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 409, body: '' }); return }
    if (bodies.length === 2) { failing.fire(); await failing.held; await route.fulfill({ status: 503, body: '' }); return }
    retrying.fire(); await retrying.held
    await route.fulfill({ json: { id: 'qa-channel', name: 'Моё изменение', revision: 8 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { await route.fulfill({ json: serverTopology('Серверное имя') }); return }
    await route.fulfill({ json: { ...serverTopology('Моё изменение'), revision: 9 } })
  })
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page), apply = applyOf(page)
  await input.fill('Моё изменение')
  await renameSubmitOf(page).click()
  await expect(apply).toBeEnabled()
  await apply.focus()
  await page.keyboard.press('Enter')
  await failing.started
  failing.release()
  await expect(page.locator('.admin-topology-error')).toContainText('503')
  await expect(comparisonOf(page)).toBeVisible()
  await expect(input).toHaveValue('Моё изменение', 'the failed apply keeps the draft')
  await expect(apply).toBeEnabled()
  await expect(apply).toBeFocused()
  await apply.click()
  await retrying.started
  expect(bodies[1], 'the first reviewed apply carries the base revision').toEqual({ name: 'Моё изменение', expected_revision: 8 })
  expect(bodies[2], 'the deliberate retry carries the exact next PATCH').toEqual({ name: 'Моё изменение', expected_revision: 8 })
  retrying.release()
  await expect(comparisonOf(page)).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('Моё изменение')
  await expect.poll(() => reads).toBe(2)
})

test('the held comparison GET disables both decisions and the refreshed revision arms the deliberate apply', async ({ page }) => {
  const payloads: unknown[] = []
  let patches = 0, reads = 0
  const held = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    patches++
    payloads.push(route.request().postDataJSON())
    if (patches === 1) { await route.fulfill({ status: 409, body: '' }); return }
    await route.fulfill({ json: { id: 'qa-channel', name: 'Моё изменение', revision: 9 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 2) { held.fire(); await held.held; await route.fulfill({ json: { ...serverTopology('Новое серверное имя'), revision: 9 } }); return }
    await route.fulfill({ json: reads === 1 ? serverTopology('Серверное имя') : { ...serverTopology('Новое имя'), revision: 10 } })
  })
  await mountRenameRefreshShell(page)
  const apply = applyOf(page), discard = comparisonOf(page).getByRole('button', { name: 'Принять серверные данные' }), refresh = compareRefreshOf(page)
  await renameInputOf(page).fill('Моё изменение')
  await renameSubmitOf(page).click()
  await expect(apply).toBeEnabled()
  await refresh.click()
  await held.started
  expect(await apply.isDisabled(), 'the held comparison GET disables the apply').toBe(true)
  expect(await discard.isDisabled(), 'the held comparison GET disables the discard').toBe(true)
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  expect(await apply.evaluate(element => element.getAttribute('aria-busy')), 'the readback hold never announces the apply busy').toBeNull()
  await apply.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await discard.evaluate(element => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  await page.waitForTimeout(100)
  expect(patches, 'the held comparison GET refuses a synthetic decision').toBe(1)
  await expect(comparisonOf(page)).toBeVisible()
  held.release()
  await expect(comparisonOf(page)).toContainText('Новое серверное имя')
  await expect(apply).toBeEnabled()
  await apply.click()
  await expect(comparisonOf(page)).toHaveCount(0)
  expect(payloads).toEqual([{ name: 'Моё изменение', expected_revision: 7 }, { name: 'Моё изменение', expected_revision: 9 }])
  await expect.poll(() => reads).toBe(3)
})