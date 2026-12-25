import { expect, test } from '@playwright/test'
import { applyServerTopology, mountMoveShell, moveErrorOf, moveFormOf, moveStatusOf, moveSubmitOf, moveTargetOf, patchedMove, topologyChangesOf } from './admin_channel_move_fixture'

// The protected 409 readback on the real channel-move trigger: a 503 attempt that keeps the
// selected destination, then the real 409 with the unchanged changed event; the server readback
// at the fresh revision 8 refreshes the editor through the existing watcher semantics; the
// explicit retry carries the refreshed revision and the exact body pair proves revisions 7, 7, 8.
// The final readback delivers the moved channel into the target category: the TEXT channel
// remains text, the actual inspector shows the target category and the gate disables the
// already-in-target move. The second test proves the focus handoff skips a disabled trigger.

const stillInGeneral = [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [
    { id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false },
    { id: 'voice-1', name: 'Голос', kind: 'VOICE', position: 1, admissionClosed: false } ] },
  { id: 'cat-b', name: 'Игры', position: 1, channels: [] },
]
const movedToGames = [
  { id: 'cat-a', name: 'Общее', position: 0, channels: [{ id: 'voice-1', name: 'Голос', kind: 'VOICE', position: 1, admissionClosed: false }] },
  { id: 'cat-b', name: 'Игры', position: 1, channels: [{ id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false }] },
]

test('the 409 readback refreshes the revision and the explicit retry issues the third exact PATCH', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/channels/*/category', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 503 }); return }
    if (bodies.length === 2) { await route.fulfill({ status: 409 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedMove('cat-b', 9) })
  })
  await mountMoveShell(page)
  const submit = moveSubmitOf(page), target = moveTargetOf(page)
  await expect(submit).toHaveCount(1)
  await target.selectOption('cat-b')
  await submit.click()
  await expect(moveErrorOf(page)).toContainText('Не удалось перенести канал (503)')
  await expect(target).toHaveValue('cat-b')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(2)
  await expect(moveErrorOf(page)).toContainText('Топология изменилась')
  expect(await topologyChangesOf(page), 'the 409 emits the unchanged changed').toBe(1)
  await applyServerTopology(page, stillInGeneral, 8)
  // The editor's preserved error semantics: the readback clears the refresh gate through sync()
  // but the alert stays until the next admitted move clears it.
  await expect(moveErrorOf(page)).toContainText('Топология изменилась')
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect.poll(() => bodies.length).toBe(3)
  expect(bodies[0], 'the first attempt carries the base revision').toEqual({ category_id: 'cat-b', expected_revision: 7 })
  expect(bodies[1], 'the retry carries the base revision').toEqual({ category_id: 'cat-b', expected_revision: 7 })
  expect(bodies[2], 'the explicit retry carries the refreshed revision').toEqual({ category_id: 'cat-b', expected_revision: 8 })
  await expect(moveStatusOf(page)).toHaveText('Канал перенесён. Обновляем список.')
  await expect(moveErrorOf(page)).toHaveCount(0)
  expect(await topologyChangesOf(page), 'the 409 and the success each emit the unchanged changed').toBe(2)
  await applyServerTopology(page, movedToGames, 9)
  await expect(page.locator('.admin-topology-inspector > header')).toContainText('Раздел: Игры')
  await expect(moveFormOf(page).locator('.admin-topology-kind')).toHaveText('Канал останется текстовым. Изменится только его раздел.')
  await expect(target).toHaveValue('cat-b')
  await expect(submit).toBeDisabled()
})

test('the successful admitted move skips the focus handoff while the refresh keeps the trigger disabled', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/channels/*/category', async route => { await held; await route.fulfill({ status: 200, contentType: 'application/json', body: patchedMove('cat-b', 8) }) })
  await mountMoveShell(page)
  const submit = moveSubmitOf(page)
  await moveTargetOf(page).selectOption('cat-b')
  await submit.focus()
  await submit.press('Enter')
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  release()
  await expect(moveStatusOf(page)).toHaveText('Канал перенесён. Обновляем список.')
  await expect(submit).toBeDisabled()
  expect(await page.evaluate(() => document.activeElement === document.body), 'the disabled trigger is never refocused').toBe(true)
})