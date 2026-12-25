import { expect, test } from '@playwright/test'
import { applyServerTopology, conflictReviewOf, mountRenameShell, patchedChannel, renameErrorOf, renameInputOf, renameStatusOf, renameSubmitOf, topologyChangesOf } from './admin_channel_rename_fixture'

// The protected explicit conflict review on the real channel-rename trigger: a 503 retry that meets
// the real 409 keeps the draft and opens the Comparison review; the server readback (fresh name at
// revision 8) arms the reviewed apply only; the confirmed apply issues the third exact PATCH at the
// refreshed revision while the normal trigger stays idle — it never initiated the apply — and the
// discard path resets the draft to the server name without another PATCH.

const serverChannels = [{ id: 'text-1', name: 'Имя сервера', kind: 'TEXT', position: 0, admissionClosed: false }]

test('the 409 readback arms the explicit review and the confirmed apply issues the third exact PATCH', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  let releaseThird!: () => void
  const third = new Promise<void>(resolve => { releaseThird = resolve })
  await page.route('**/api/v1/admin/channels/*', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 503 }); return }
    if (bodies.length === 2) { await route.fulfill({ status: 409 }); return }
    await third
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedChannel('Ваше имя', 9) })
  })
  await mountRenameShell(page)
  const submit = renameSubmitOf(page), input = renameInputOf(page)
  await expect(submit).toHaveCount(1)
  await input.fill('Ваше имя')
  await submit.click()
  await expect(renameErrorOf(page)).toContainText('Не удалось переименовать канал (503)')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(2)
  await expect(conflictReviewOf(page)).toBeVisible()
  await expect(conflictReviewOf(page)).toContainText('Другой администратор изменил данные')
  await expect(submit).toBeDisabled()
  await applyServerTopology(page, serverChannels, 8)
  await expect(conflictReviewOf(page)).toContainText('Имя сервера')
  const apply = conflictReviewOf(page).getByRole('button', { name: 'Проверено — применить моё изменение' })
  await expect(apply).toBeEnabled()
  await apply.click()
  await expect.poll(() => bodies.length).toBe(3)
  expect(bodies[0], 'the first attempt carries the base revision').toEqual({ name: 'Ваше имя', expected_revision: 7 })
  expect(bodies[1], 'the retry carries the base revision').toEqual({ name: 'Ваше имя', expected_revision: 7 })
  expect(bodies[2], 'the confirmed apply carries the refreshed revision').toEqual({ name: 'Ваше имя', expected_revision: 8 })
  // While the third PATCH is held the normal trigger stays idle: it never initiated the apply.
  await expect(submit).toHaveAccessibleName('Переименовать канал')
  await expect(submit).toBeDisabled()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  await expect(input).toBeDisabled()
  releaseThird()
  await expect(renameStatusOf(page)).toHaveText('Канал переименован. Обновляем список.')
  await expect(input).toHaveValue('Ваше имя')
  await expect(conflictReviewOf(page)).toHaveCount(0)
  expect(await topologyChangesOf(page), 'the 409 and the confirmed apply each emit the unchanged changed').toBe(2)
})

test('the ready conflict review keeps the discard reset without issuing another PATCH', async ({ page }) => {
  let patches = 0
  await page.route('**/api/v1/admin/channels/*', async route => { patches++; await route.fulfill({ status: 409 }) })
  await mountRenameShell(page)
  const submit = renameSubmitOf(page), input = renameInputOf(page)
  await expect(submit).toHaveCount(1)
  await input.fill('Моё изменение')
  await submit.click()
  await expect(conflictReviewOf(page)).toBeVisible()
  await applyServerTopology(page, serverChannels, 8)
  await expect(conflictReviewOf(page)).toContainText('Имя сервера')
  await conflictReviewOf(page).getByRole('button', { name: 'Принять серверные данные' }).click()
  await expect(conflictReviewOf(page)).toHaveCount(0)
  await expect(input).toHaveValue('Имя сервера')
  await expect(submit).toBeEnabled()
  expect(patches, 'the discard never issues another PATCH').toBe(1)
})