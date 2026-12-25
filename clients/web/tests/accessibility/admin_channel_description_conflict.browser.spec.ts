import { expect, test } from '@playwright/test'
import { applyServerTopology, descriptionErrorOf, descriptionInputOf, descriptionStatusOf, descriptionSubmitOf, mountDescriptionShell, patchedDescription, topologyChangesOf } from './admin_channel_description_fixture'

// The protected 409 readback on the real channel-description trigger: a 503 retry that meets the
// real 409 keeps the draft and emits the unchanged changed event; the server readback (server
// description at the fresh revision 8) refreshes the editor through the existing watcher
// semantics; the user explicitly retypes and the third PATCH carries the refreshed revision while
// the exact body pair proves revisions 7, 7, 8 and the unchanged status semantics.

test('the 409 readback refreshes the server description and revision and the explicit retype issues the third exact PATCH', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/admin/channels/*/description', async route => {
    bodies.push(route.request().postDataJSON())
    if (bodies.length === 1) { await route.fulfill({ status: 503 }); return }
    if (bodies.length === 2) { await route.fulfill({ status: 409 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: patchedDescription('Моё новое описание', 9) })
  })
  await mountDescriptionShell(page)
  const submit = descriptionSubmitOf(page), input = descriptionInputOf(page)
  await expect(submit).toHaveCount(1)
  await input.fill('Моё описание')
  await submit.click()
  await expect(descriptionErrorOf(page)).toContainText('Сервис временно не отвечает. Попробуйте позже.')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(2)
  await expect(descriptionErrorOf(page)).toContainText('Данные изменились. Обновите их перед повтором.')
  expect(await topologyChangesOf(page), 'the 409 emits the unchanged changed').toBe(1)
  await applyServerTopology(page, [{ id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false, description: 'Описание сервера после конфликта' }], 8)
  await expect(input).toHaveValue('Описание сервера после конфликта')
  await expect(descriptionErrorOf(page)).toHaveCount(0)
  await expect(submit).toBeEnabled()
  await input.fill('Моё новое описание')
  await submit.click()
  await expect.poll(() => bodies.length).toBe(3)
  expect(bodies[0], 'the first attempt carries the base revision').toEqual({ description: 'Моё описание', expected_revision: 7 })
  expect(bodies[1], 'the retry carries the base revision').toEqual({ description: 'Моё описание', expected_revision: 7 })
  expect(bodies[2], 'the explicit retype carries the refreshed revision').toEqual({ description: 'Моё новое описание', expected_revision: 8 })
  await expect(descriptionStatusOf(page)).toHaveText('Описание сохранено.')
  expect(await topologyChangesOf(page), 'the 409 and the success each emit the unchanged changed').toBe(2)
})