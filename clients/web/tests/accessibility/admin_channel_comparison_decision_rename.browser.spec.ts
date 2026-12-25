import { type Locator, type Page, expect, test } from '@playwright/test'
import { compareRefreshOf, comparisonOf, holdGate, mountRenameRefreshShell, renameInputOf, renameSubmitOf, retryOf, serverTopology } from './admin_channel_rename_refresh_fixture'

// The Comparison decision pair on the real store: the reviewed apply renders through the shared
// primary ActionButton with the reserved «Применяем…» pair and is the only control that announces
// a busy during a held reviewed mutation, while the refresh and the discard stay disabled with
// their idle labels; a held mutation refuses manual re-dispatch of every decision, and the
// discard never mutates: it closes the review and returns the focus to the rename input.

const applyOf = (page: Page): Locator => comparisonOf(page).locator('button').filter({ hasText: /Проверено — применить моё изменение|Применяем/ })
const discardOf = (page: Page): Locator => comparisonOf(page).getByRole('button', { name: 'Принять серверные данные' })
const visibleLabelOf = (button: Locator): Promise<string> => button.evaluate(element => [...element.querySelectorAll('.action-button__label')].filter(span => getComputedStyle(span).visibility === 'visible').map(span => span.textContent).join(''))

test('the reviewed rename apply owns the busy pair, holds both decisions and refuses synthetic re-dispatch', async ({ page }) => {
  let patches = 0, reads = 0
  const reviewed = holdGate()
  await page.route('**/api/v1/admin/channels/qa-channel', async route => {
    patches++
    if (patches === 1) { await route.fulfill({ status: 409, body: '' }); return }
    reviewed.fire(); await reviewed.held
    await route.fulfill({ status: 503, body: '' })
  })
  await page.route('**/api/v1/channels', route => { reads++; return route.fulfill({ json: serverTopology('Серверное имя') }) })
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page), submit = renameSubmitOf(page), apply = applyOf(page), discard = discardOf(page), refresh = compareRefreshOf(page)
  await input.fill('Моё изменение')
  await submit.click()
  await expect(comparisonOf(page)).toBeVisible()
  await expect(apply).toHaveClass(/action-button--primary/)
  expect(await apply.evaluate(element => element.querySelectorAll('.action-button__label--hidden').length), 'the busy label stays reserved while idle').toBe(1)
  expect(await discard.evaluate(element => element.querySelectorAll('.action-button__labels').length), 'the discard never reserves a busy pair').toBe(0)
  const idle = await apply.boundingBox()
  await apply.focus()
  await page.keyboard.press('Enter')
  await reviewed.started
  expect(await apply.evaluate(element => ({ disabled: (element as HTMLButtonElement).disabled, busy: element.getAttribute('aria-busy') }))).toEqual({ disabled: true, busy: 'true' })
  expect(await visibleLabelOf(apply), 'only the reviewed apply announces the busy pair').toBe('Применяем…')
  const held = await apply.boundingBox()
  expect(Math.abs(idle!.width - held!.width), 'the held apply keeps its width').toBeLessThanOrEqual(1)
  expect(Math.abs(idle!.height - held!.height), 'the held apply keeps its height').toBeLessThanOrEqual(1)
  await expect(discard).toBeDisabled()
  expect(await discard.evaluate(element => element.getAttribute('aria-busy'))).toBeNull()
  expect(await visibleLabelOf(discard), 'the discard keeps its idle label').toBe('Принять серверные данные')
  await expect(refresh).toBeDisabled()
  expect(await refresh.evaluate(element => element.getAttribute('aria-busy'))).toBeNull()
  expect(await visibleLabelOf(refresh), 'the refresh keeps its idle label').toBe('Обновить сравнение')
  await expect(submit).toBeDisabled()
  expect(await submit.evaluate(element => element.getAttribute('aria-busy'))).toBeNull()
  expect(await visibleLabelOf(submit), 'the original trigger stays honestly idle').toBe('Переименовать канал')
  await comparisonOf(page).evaluate(element => {
    for (const control of element.querySelectorAll('button')) control.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(100)
  expect(patches, 'the held reviewed mutation refuses every synthetic decision').toBe(2)
  expect(reads, 'the held reviewed mutation admits no tail read').toBe(1)
  reviewed.release()
  await expect(page.locator('.admin-topology-error')).toContainText('503')
  await expect(comparisonOf(page)).toBeVisible()
  await expect(input).toHaveValue('Моё изменение', 'the failed apply keeps the draft')
})

test('the discard closes the review without a mutation and returns the focus to the rename input', async ({ page }) => {
  let patches = 0
  await page.route('**/api/v1/admin/channels/qa-channel', route => { patches++; return route.fulfill({ status: 409, body: '' }) })
  await page.route('**/api/v1/channels', route => route.fulfill({ json: serverTopology('Серверное имя') }))
  await mountRenameRefreshShell(page)
  const input = renameInputOf(page), submit = renameSubmitOf(page), discard = discardOf(page)
  await input.fill('Моё изменение')
  await submit.click()
  await expect(comparisonOf(page)).toBeVisible()
  await discard.click()
  await expect(comparisonOf(page)).toHaveCount(0)
  expect(patches, 'the discard never issues another PATCH').toBe(1)
  await expect(input).toHaveValue('Серверное имя')
  await expect(submit).toBeEnabled()
  await expect(retryOf(page)).toHaveCount(0)
  await expect(input).toBeFocused()
})