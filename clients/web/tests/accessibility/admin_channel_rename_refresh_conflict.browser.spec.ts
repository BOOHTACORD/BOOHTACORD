import { expect, test } from '@playwright/test'
import { compareRefreshOf, comparisonOf, holdGate, mountRenameRefreshShell, renameFormOf, renameInputOf, renameSubmitOf, retryOf, serverTopology } from './admin_channel_rename_refresh_fixture'

// The Comparison «Обновить сравнение» trigger on the real store: it renders through the shared
// secondary ActionButton with the reserved 'Обновляем…' pair and the owner's refresh-specific busy
// ownership — one held GET, both explicit triggers disabled and the trigger truthfully busy, the
// stable idle box — and the failed explicit refresh returns the focus it actually held. The ready
// review keeps its discard reset and the revision-8 arming untouched for the unmigrated callers.

test('the comparison refresh owns one held GET, keeps its geometry and restores the focus after 503', async ({ page }) => {
  let reads = 0, patches = 0
  const automatic = holdGate(), failing = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => { patches++; await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', async route => {
    reads++
    if (reads === 1) { automatic.fire(); await automatic.held; await route.fulfill({ status: 503, body: '' }); return }
    failing.fire(); await failing.held; await route.fulfill({ status: 503, body: '' })
  })
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page), retry = retryOf(page), refresh = compareRefreshOf(page)
  await input.fill('Новое имя')
  await renameSubmitOf(page).click()
  await automatic.started
  automatic.release()
  await expect(retry).toBeEnabled()
  await expect(refresh).toHaveClass(/action-button--secondary/)
  expect(await refresh.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved but hidden').toBe(1)
  const idle = await refresh.boundingBox()
  // Park the pointer at a neutral position first: the walk's immediate hover capture otherwise
  // raced the browser's first-move hover state at root 200% (3e3 finding).
  await page.mouse.move(0, 0)
  await refresh.focus()
  await page.keyboard.press('Enter')
  await failing.started
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toBeDisabled()
  await expect(retry).toBeDisabled()
  const held = await refresh.boundingBox()
  expect(Math.abs(idle!.width - held!.width), 'the held comparison refresh keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - held!.height), 'the held comparison refresh keeps its height').toBeLessThanOrEqual(1)
  await renameFormOf(page).evaluate(element => {
    const own = element.querySelector<HTMLButtonElement>(':scope > button[type="button"]')!
    const other = element.querySelector<HTMLButtonElement>('.admin-conflict-review button')!
    own.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    other.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(100)
  expect(reads, 'the held comparison GET refuses a tail read').toBe(2)
  failing.release()
  await expect(refresh).toBeEnabled()
  await expect(refresh).toBeFocused()
  await expect(input).toHaveValue('Новое имя', 'the failed readback keeps the dirty draft')
  expect(patches).toBe(1)
  expect(reads).toBe(2)
})

test('the ready comparison review keeps the discard reset and the revision-8 arming', async ({ page }) => {
  let patches = 0
  await page.route('**/api/v1/admin/channels/qa-channel', async route => { patches++; await route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', route => route.fulfill({ json: serverTopology('Имя сервера') }))
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page)
  await input.fill('Моё изменение')
  await renameSubmitOf(page).click()
  await expect(comparisonOf(page)).toBeVisible()
  await expect(comparisonOf(page)).toContainText('Имя сервера')
  await expect(comparisonOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' })).toBeEnabled()
  await comparisonOf(page).getByRole('button', { name: 'Принять серверные данные' }).click()
  await expect(comparisonOf(page)).toHaveCount(0)
  await expect(input).toHaveValue('Имя сервера')
  await expect(renameSubmitOf(page)).toBeEnabled()
  await expect(retryOf(page)).toHaveCount(0)
  expect(patches).toBe(1)
})