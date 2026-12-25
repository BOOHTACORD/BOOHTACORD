import { expect, test } from '@playwright/test'
import { compareRefreshOf, comparisonOf, holdGate, mountRenameRefreshShell, renameInputOf, renameSubmitOf, retryOf, serverTopology } from './admin_channel_rename_refresh_fixture'

// The comparison refresh during a held reviewed rename PATCH (not a readback GET): the parent
// mutation busy holds it disabled, but the busy announcement belongs to the owner's real readback
// only — the trigger keeps its idle visible label and no aria-busy, a synthetic dispatch emits no
// tail GET, and the reviewed mutation's normal completion fires the automatic readback.

test('the comparison refresh stays idle-labelled while a reviewed mutation is held', async ({ page }) => {
  let reads = 0, patches = 0
  const reviewed = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    patches++
    if (patches === 1) { await route.fulfill({ status: 409, body: '' }); return }
    reviewed.fire(); await reviewed.held
    await route.fulfill({ json: { id: 'qa-channel', name: 'Имя сервера', revision: 8 } })
  })
  await page.route('**/api/v1/channels', async route => {
    reads++
    await route.fulfill({ json: reads === 1 ? serverTopology('Имя сервера') : { ...serverTopology('Имя сервера'), revision: 9 } })
  })
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page), refresh = compareRefreshOf(page), retry = retryOf(page)
  await input.fill('Моё изменение')
  await renameSubmitOf(page).click()
  await expect(comparisonOf(page)).toBeVisible()
  await expect(comparisonOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' })).toBeEnabled()
  await comparisonOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' }).click()
  await reviewed.started
  await expect(refresh).toBeDisabled()
  await expect(refresh).not.toHaveAttribute('aria-busy')
  expect(await refresh.evaluate(element => [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible').map(span => span.textContent).join('')), 'the held mutation never announces a readback').toBe('Обновить сравнение')
  await comparisonOf(page).evaluate(element => {
    element.querySelector('.admin-conflict-review button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(100)
  expect(reads, 'the held reviewed PATCH admits no tail GET').toBe(1)
  expect(patches).toBe(2)
  await expect(retry, 'the synced readback cleared the stale retry trigger').toHaveCount(0)
  reviewed.release()
  await expect.poll(() => reads).toBe(2)
  await expect(comparisonOf(page)).toHaveCount(0)
  await expect(retryOf(page)).toHaveCount(0)
  await expect(input).toHaveValue('Имя сервера')
})