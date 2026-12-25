import { expect, test } from '@playwright/test'
import { alertOf, assertLabelParity, cancelOf, guildSettingsBody, mountGuildShell, saveOf, statusOf } from './guild_settings_fixture'

// U05 shared action contract on the real guild-settings leaf: Cancel, the native-submit Save and the
// explicit load retry render through the shared ActionButton; busy+revision tell save busy
// ('Сохраняем…') from load busy ('Загружаем…'). A clicked retry never disappears while in flight: it
// announces pending with a stable box, keeps focus, and no second command runs; all owner semantics stay.

test('the guild command controls are shared action buttons with owned label paint, native submit and preserved selectors', async ({ page }) => {
  let writes = 0
  await page.route('**/api/v1/admin/guild-settings**', async route => {
    if (route.request().method() === 'PATCH') { writes++; await route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody('Мой черновик', 2) }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody() })
  })
  await mountGuildShell(page)
  const name = page.getByLabel('Название гильдии', { exact: true })
  await expect(name).toHaveValue('Тестовая гильдия')
  await expect(page.locator('.guild-settings .action-button')).toHaveCount(2)
  const save = saveOf(page), cancel = cancelOf(page)
  await expect(save).toHaveAttribute('type', 'submit')
  await assertLabelParity(save, 'save')
  await assertLabelParity(cancel, 'cancel')
  await expect(save).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible()
  await name.fill('Мой черновик')
  await expect(statusOf(page)).toHaveText('Есть несохранённые изменения')
  await name.press('Enter')
  await expect.poll(() => writes).toBe(1)
  await expect(statusOf(page)).toHaveText('Настройки сохранены.')
  await name.fill('Второй черновик')
  await cancel.click()
  await expect(name).toHaveValue('Мой черновик')
  await expect(save).toBeDisabled()
  await expect(page.getByLabel('Приветствия новых участников', { exact: true }).locator('option')).toHaveCount(2)
  const afk = page.getByLabel('AFK-канал', { exact: true }), timeout = page.getByLabel('Перемещать после неактивности', { exact: true })
  await expect(afk.locator('option')).toHaveCount(2)
  await afk.selectOption('voice-1')
  await expect(timeout).toBeEnabled(); await expect(timeout).toHaveValue('300')
  await afk.selectOption('')
  await expect(timeout).toBeDisabled(); await expect(timeout).toHaveValue('0')
})

test('one held save announces the shared busy contract once, survives 503 with the draft and retries a 409 with the re-read revision', async ({ page }) => {
  let reads = 0, writes = 0
  const bodies: Array<Record<string, unknown>> = []
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/guild-settings**', async route => {
    if (route.request().method() === 'GET') { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody(reads === 2 ? 'Чужая правка' : 'Тестовая гильдия', reads === 2 ? 2 : 1) }); return }
    writes++; bodies.push(route.request().postDataJSON())
    if (writes === 1) { await held; await route.fulfill({ status: 503 }); return }
    if (writes === 2) { await route.fulfill({ status: 409 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody('Мой черновик', 3) })
  })
  await mountGuildShell(page)
  const name = page.getByLabel('Название гильдии', { exact: true })
  await expect(name).toHaveValue('Тестовая гильдия')
  await expect(page.locator('.guild-settings .action-button')).toHaveCount(2)
  const save = saveOf(page), cancel = cancelOf(page)
  await name.fill('Мой черновик')
  const idle = await save.boundingBox()
  await save.click()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Сохраняем…', exact: true })).toBeVisible()
  const heldBox = await save.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held save keeps its width').toBeLessThanOrEqual(1); expect(Math.abs(idle!.height - heldBox!.height), 'the held save keeps its height').toBeLessThanOrEqual(1)
  await expect(statusOf(page)).toHaveText('Сохраняем…')
  await expect(cancel).toBeDisabled(); await expect(cancel).not.toHaveAttribute('aria-busy', 'true')
  await save.dispatchEvent('click')
  expect(writes, 'one held mutation is never re-issued').toBe(1)
  release()
  await expect(alertOf(page)).toContainText('Не удалось обновить настройки (503)'); await expect(name).toHaveValue('Мой черновик')
  await expect(save).toBeEnabled(); await expect(save).not.toHaveAttribute('aria-busy', 'true')
  await save.click()
  await expect.poll(() => writes).toBe(2)
  await expect(alertOf(page)).toContainText('другой администратор'); await expect(name).toHaveValue('Мой черновик'); await expect(save).toBeEnabled()
  await save.click()
  await expect.poll(() => writes).toBe(3)
  expect(bodies[2].expected_revision, 'the explicit retry saves with the re-read revision').toBe(2)
  await expect(statusOf(page)).toHaveText('Настройки сохранены.')
})

test('a failed load keeps the explicit retry, which admits a synchronous double click once, announces pending with a stable box, keeps focus, survives a second failure and then loads', async ({ page }) => {
  let reads = 0, released = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/v1/admin/guild-settings**', async route => {
    reads++
    if (reads === 1) { await route.fulfill({ status: 503 }); return }
    if (!released) { await held; await route.fulfill({ status: 500 }); return }
    await route.fulfill({ status: 200, contentType: 'application/json', body: guildSettingsBody() })
  })
  await mountGuildShell(page)
  await expect(alertOf(page)).toContainText('(503)')
  await expect(page.getByRole('button', { name: 'Загрузить настройки', exact: true })).toBeVisible()
  const retry = page.locator('.guild-settings > .action-button--secondary')
  await expect(page.getByLabel('Название гильдии', { exact: true })).toBeDisabled(); await expect(saveOf(page)).toBeDisabled()
  const idle = await retry.boundingBox()
  // Two synchronous real clicks land in one page task, before Vue can flush the busy prop to ActionButton.
  await retry.evaluate(element => { element.click(); element.click() })
  await expect(retry).toHaveAttribute('aria-busy', 'true') // stays enabled: a natively disabled control would drop the clicked focus
  await expect(page.getByRole('button', { name: 'Загружаем…', exact: true })).toBeVisible(); await expect(statusOf(page)).toHaveText('Загружаем…')
  const heldBox = await retry.boundingBox()
  expect(Math.abs(idle!.width - heldBox!.width), 'the held retry keeps its width').toBeLessThanOrEqual(1); expect(Math.abs(idle!.height - heldBox!.height), 'the held retry keeps its height').toBeLessThanOrEqual(1)
  await retry.click() // a real click while held focuses the control; the rendered busy prop gates it
  expect(await retry.evaluate(element => element === document.activeElement), 'the clicked retry keeps focus').toBe(true)
  await retry.dispatchEvent('click')
  expect(reads, 'the synchronous double click admits exactly one load and the held retry is never re-issued').toBe(2)
  released = true; release()
  await expect(alertOf(page)).toContainText('(500)')
  await expect(retry).toBeVisible(); await expect(retry).toBeEnabled(); await expect(retry).not.toHaveAttribute('aria-busy', 'true')
  expect(await retry.evaluate(element => element === document.activeElement), 'the failed retry keeps focus for recovery').toBe(true)
  await retry.click()
  const loaded = page.getByLabel('Название гильдии', { exact: true })
  await expect(loaded).toBeEnabled(); await expect(loaded).toHaveValue('Тестовая гильдия'); await expect(retry).toHaveCount(0)
  expect(reads, 'the whole lifecycle issues exactly three reads').toBe(3)
})