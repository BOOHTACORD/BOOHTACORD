import { expect, test, type Page } from '@playwright/test'

// Issue #956 U15 B packet 3b: the member topology destructive family (empty category delete, text
// archive, voice close) shares one attempt/gate contract on the real mounted owner. A lost response
// is an explicitly unconfirmed outcome that gates only its own account+target: the trigger for a
// gated target stays inert (no confirmation, no request), «Проверить результат команды» reads the
// actor's own receipt (GET /api/v1/topology-commands/{clientRequestID}) — a proving receipt that
// matches actor/nonce/target confirms the gate, a mismatched receipt never proves it, and a missing
// receipt never proves non-execution and unlocks «Повторить ту же команду» — which re-issues the
// identical admitted nonce only behind a fresh explicit confirmation of the current target/account/
// revision. A duplicate trigger while a confirmation is held never changes the held dialog's label
// or issues a request; an account/target move fences the held command's late outcome (it guards its
// origin and presents nothing into the new context); definite rejections keep the shared wording
// (401 session path, 403 real-permission refresh with the trigger gated away, off-contract 404 as a
// target-specific denial, 409 authoritative refresh, 429/503 one deliberate same-nonce retry). The
// voice outcome never promises a physical SFU disconnect (202 CLOSING is an acceptance).

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'
const DONE = 'Изменение выполнено.'

interface RemoveQa {
  account: { value: string }
  selected: { value: string }
  topology: { value: { revision: number; categories: Array<Record<string, unknown>> } }
  permissions: { value: Record<string, boolean> }
  changed: number
}

interface MutationLog { bodies: Array<Record<string, unknown>> }

async function mountRemove(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async () => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const categories = [
      { id: 'cat-empty', name: 'QA пустой', position: 0, channels: [] },
      { id: 'cat-empty-2', name: 'QA второй', position: 1, channels: [] },
      { id: 'cat-main', name: 'QA раздел', position: 2, channels: [
        { id: 'chan-text', name: 'QA текст', kind: 'TEXT', position: 0, admissionClosed: false },
        { id: 'chan-voice', name: 'QA голос', kind: 'VOICE', position: 1, admissionClosed: false },
      ] },
    ]
    const account = ref('qa-fixture')
    const selected = ref('chan-text')
    const topology = ref({ revision: 1, categories })
    const permissions = ref({ 'category.create': true, 'category.delete': true, 'channel.text.create': true, 'channel.text.delete': true, 'channel.voice.create': true, 'channel.voice.delete': true })
    const handle = window as unknown as { __qa?: RemoveQa }
    handle.__qa = { account, selected, topology, permissions, changed: 0 }
    createApp({
      render: () => h(Actions, {
        accountId: account.value, selectedChannelId: selected.value, voicePresence: null, topology: topology.value, permissions: permissions.value,
        onChanged: () => { handle.__qa!.changed++; void fetch('/api/v1/channels') },
      }),
    }).use(createPinia()).mount('#mount')
  })
}

// outcome(): 'abort' | '401' | '403' | '404' | '409' | '429' | '500' | '503' | 'success' |
// 'hold-abort' | 'hold-success' — a held mutation parks until release() and then finalizes.
async function mutationRoute(page: Page, pattern: RegExp, log: MutationLog, outcome: (attempt: number) => string, result: { type: string; id: string; state: string }) {
  let attempt = 0
  let startedResolve!: () => void
  let releaseRoute!: () => void
  const started = new Promise<void>(resolve => { startedResolve = resolve })
  const held = new Promise<void>(resolve => { releaseRoute = resolve })
  await page.route(pattern, async route => {
    attempt++
    const body = route.request().postDataJSON() as Record<string, unknown>
    log.bodies.push(body)
    const mode = outcome(attempt)
    if (mode.startsWith('hold')) { startedResolve(); await held }
    if (mode === 'abort' || mode === 'hold-abort') { await route.abort(); return }
    if (mode !== 'success' && mode !== 'hold-success') { await route.fulfill({ status: Number(mode), contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE', message: `Fixture HTTP ${mode}` } }) }); return }
    await route.fulfill({ status: result.state === 'CLOSING' ? 202 : 200, contentType: 'application/json', body: JSON.stringify({ client_request_id: body.client_request_id, topology_revision: 2, result: { resource_type: result.type, resource_id: result.id, state: result.state } }) })
  })
  return { release: releaseRoute, started }
}

const categoryRoute = (page: Page, log: MutationLog, outcome: (attempt: number) => string) => mutationRoute(page, /\/api\/v1\/categories\/[^/]+$/, log, outcome, { type: 'CATEGORY', id: 'cat-empty', state: 'DELETED' })
const textRoute = (page: Page, log: MutationLog, outcome: (attempt: number) => string) => mutationRoute(page, /\/api\/v1\/channels\/[^/]+$/, log, outcome, { type: 'TEXT_CHANNEL', id: 'chan-text', state: 'ARCHIVED' })
const voiceRoute = (page: Page, log: MutationLog, outcome: (attempt: number) => string) => mutationRoute(page, /\/api\/v1\/voice-channels\/[^/]+\/close-admission$/, log, outcome, { type: 'VOICE_CHANNEL', id: 'chan-voice', state: 'CLOSING' })

function receiptRoute(page: Page, reads: { count: number }, outcome: (reads: number) => '404' | '200' | '200-mismatch' | '500', target: { type: string; id: string }): Promise<void> {
  return page.route(/\/api\/v1\/topology-commands\/[^/]+$/, route => {
    reads.count++
    const mode = outcome(reads.count)
    if (mode === '404') return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'COMMAND_NOT_FOUND', message: 'Результат команды не найден' } }) })
    if (mode === '500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE', message: 'Fixture HTTP 500' } }) })
    const nonce = new URL(route.request().url()).pathname.split('/').pop()!
    const resourceId = mode === '200-mismatch' ? 'other-resource' : target.id
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ client_request_id: nonce, topology_revision: 2, result: { resource_type: target.type, resource_id: resourceId, state: 'ACTIVE' } }) })
  })
}

function topologyRoute(page: Page, reads: { count: number }): Promise<void> {
  return page.route(/\/api\/v1\/channels$/, route => {
    reads.count++
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 2, categories: [] }) })
  })
}

const categoryTrigger = (page: Page, name: string) => page.getByRole('button', { name: `Действия с разделом ${name}`, exact: true })
const channelTrigger = (page: Page, name: string) => page.getByRole('button', { name: `Действия с каналом ${name}`, exact: true })
const menu = (page: Page) => page.locator('.channel-context-menu')
const confirmDialog = (page: Page) => page.getByRole('dialog', { name: 'Подтвердите действие', exact: true })
const removeError = (page: Page) => page.locator('.topology-remove-error')
const recovery = (page: Page) => page.locator('.topology-remove-recovery')
const gateRows = (page: Page) => page.locator('.topology-remove-gate')
const checkButton = (page: Page, name: string) => page.getByRole('button', { name: `Проверить результат команды: «${name}»`, exact: true })
const replayButton = (page: Page, name: string) => page.getByRole('button', { name: `Повторить ту же команду: «${name}»`, exact: true })

async function confirmCategoryDelete(page: Page, name = 'QA пустой'): Promise<void> {
  await categoryTrigger(page, name).click()
  await confirmDialog(page).getByRole('button', { name: 'Удалить', exact: true }).click()
}

test('an empty category delete confirms natively and issues exactly one DELETE with the confirmed revision', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const reads = { count: 0 }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, reads)
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Удалить «QA пустой»? Пустой раздел будет удалён. Это действие нельзя отменить.')
  await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText(DONE)
  expect(log.bodies, 'exactly one DELETE for the confirmed target').toHaveLength(1)
  expect(log.bodies[0]).toMatchObject({ expected_revision: 1, confirm_delete: true })
  expect(String(log.bodies[0]!.client_request_id)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  expect(reads.count, 'the success tail refreshes the topology exactly once').toBe(1)
  await expect(recovery(page)).toHaveCount(0)
})

test('a text channel archives through the menu with the retained-history wording and one DELETE', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const reads = { count: 0 }
  await textRoute(page, log, () => 'success')
  await topologyRoute(page, reads)
  await mountRemove(page)
  await channelTrigger(page, 'QA текст').click()
  await menu(page).getByRole('menuitem', { name: 'Архивировать канал...' }).click()
  const dialog = confirmDialog(page)
  await expect(dialog).toContainText('Архивировать «QA текст»? Канал скроется из списка, а история сообщений сохранится. Это действие нельзя отменить.')
  await dialog.getByRole('button', { name: 'Архивировать', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText(DONE)
  expect(log.bodies).toHaveLength(1)
  expect(log.bodies[0]).toMatchObject({ expected_revision: 1, confirm_archive: true })
  expect(reads.count).toBe(1)
})

test('a voice channel close accepts the 202 CLOSING state without promising a physical disconnect', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const reads = { count: 0 }
  await voiceRoute(page, log, () => 'success')
  await topologyRoute(page, reads)
  await mountRemove(page)
  await channelTrigger(page, 'QA голос').click()
  await menu(page).getByRole('menuitem', { name: 'Закрыть голосовой канал...' }).click()
  const dialog = confirmDialog(page)
  await expect(dialog).toContainText('Закрыть «QA голос»?')
  await expect(dialog).toContainText('media-доступа')
  await expect(dialog).not.toContainText('Участники будут отключены')
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText('Закрытие голосового канала принято.')
  expect(log.bodies).toHaveLength(1)
  expect(log.bodies[0]).toMatchObject({ expected_revision: 1, confirm_close: true })
  expect(reads.count).toBe(1)
})

test('a duplicate trigger while a confirmation is held never changes the held label or issues a request', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  // A synthetic duplicate activation for a different-kind target lands while the category dialog is held.
  await channelTrigger(page, 'QA голос').dispatchEvent('click')
  await menu(page).getByRole('menuitem', { name: 'Закрыть голосовой канал...' }).dispatchEvent('click')
  await expect(dialog.getByRole('button', { name: 'Удалить', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Закрыть', exact: true })).toHaveCount(0)
  expect(log.bodies, 'the rejected duplicate never issues a mutation').toHaveLength(0)
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(categoryTrigger(page, 'QA пустой')).toBeFocused()
})

test('a target that stops being current while its confirmation is held cancels without a mutation', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  await expect(confirmDialog(page)).toBeVisible()
  await page.evaluate(() => {
    const handle = (window as unknown as { __qa: RemoveQa }).__qa
    const categories = handle.topology.value.categories as Array<Record<string, unknown>>
    handle.topology.value = { revision: 1, categories: categories.map((category) => category.id === 'cat-empty' ? { ...category, channels: [{ id: 'chan-new', name: 'Новый', kind: 'TEXT', position: 0, admissionClosed: false }] } : category) }
  })
  await expect(confirmDialog(page)).toBeHidden()
  expect(log.bodies, 'a cancelled confirmation never dispatches').toHaveLength(0)
  await expect(page.locator('.topology-action-error')).toHaveText('Структура изменилась. Действие не выполнено; обновите список и подтвердите его ещё раз.')
})

test('an account switch fences a held command: the late lost response guards its origin and presents nothing', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const held = await categoryRoute(page, log, () => 'hold-abort')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await held.started
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.account.value = 'qa-other' })
  held.release()
  await page.waitForTimeout(300)
  await expect(removeError(page)).toHaveCount(0)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  expect((await page.evaluate(() => (window as unknown as { __qa: RemoveQa }).__qa.changed)), 'the late outcome never refreshes the moved context').toBe(0)
  await expect(recovery(page)).toHaveCount(0)
  // Returning to the origin re-surfaces its gate — the lost response kept guarding it (Check alone).
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.account.value = 'qa-fixture' })
  await expect(recovery(page)).toBeVisible()
  await expect(checkButton(page, 'QA пустой')).toBeVisible()
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  expect(log.bodies, 'the fenced command is never blind-duplicated').toHaveLength(1)
})

test('a late success of a switched-away account never touches the new context', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const held = await categoryRoute(page, log, () => 'hold-success')
  const reads = { count: 0 }
  await topologyRoute(page, reads)
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await held.started
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.account.value = 'qa-other' })
  held.release()
  await page.waitForTimeout(300)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  await expect(removeError(page)).toHaveCount(0)
  await expect(recovery(page)).toHaveCount(0)
  expect(reads.count, 'the fenced success never refreshes the moved context').toBe(0)
})

test('an unknown outcome gates the target behind Check alone, the verified missing receipt and a fresh-confirmation same-nonce replay', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, attempt => (attempt === 1 ? 'abort' : 'success'))
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '404', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await expect(removeError(page)).toHaveText(UNCONFIRMED)
  // The gated target is inert: a trigger click opens no confirmation and issues no request.
  await categoryTrigger(page, 'QA пустой').click()
  await expect(confirmDialog(page)).toHaveCount(0)
  expect(log.bodies, 'a gated target never blind-duplicates').toHaveLength(1)
  // Before the verified missing receipt the recovery row offers Check alone.
  await expect(recovery(page)).toBeVisible()
  await expect(checkButton(page, 'QA пустой')).toBeVisible()
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  expect(reads.count, 'no receipt read happens without the explicit check').toBe(0)
  await checkButton(page, 'QA пустой').click()
  await expect(removeError(page)).toHaveText(NOT_PROVEN)
  expect(reads.count, 'the explicit check reads the actor command receipt exactly once').toBe(1)
  await expect(replayButton(page, 'QA пустой')).toBeVisible()
  expect(log.bodies, 'a missing receipt never triggers a replay by itself').toHaveLength(1)
  // The deliberate replay re-asks a fresh explicit confirmation of the current target/account/revision.
  await replayButton(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Повторить команду для «QA пустой»?')
  await expect(dialog).toContainText('Результат предыдущей попытки не подтверждён')
  await expect(dialog.getByRole('button', { name: 'Повторить', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
  expect(log.bodies, 'the replay is exactly one more mutation').toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the replay re-issues the identical admitted nonce').toBe(log.bodies[0]!.client_request_id)
  await expect(recovery(page)).toHaveCount(0)
})

test('a proving receipt read matching actor/nonce/target confirms without re-mutating', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '200', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await expect(removeError(page)).toHaveText(UNCONFIRMED)
  await checkButton(page, 'QA пустой').click()
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
  expect(log.bodies, 'a proven command is never re-mutated').toHaveLength(1)
  expect(reads.count, 'the proving check is exactly one receipt read').toBe(1)
  await expect(recovery(page)).toHaveCount(0)
})

test('a receipt that does not match the attempt target never proves the command', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '200-mismatch', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await checkButton(page, 'QA пустой').click()
  await expect(removeError(page)).toHaveText(NOT_PROVEN)
  await expect(recovery(page)).toBeVisible()
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  expect(log.bodies, 'a mismatched receipt never re-mutates').toHaveLength(1)
})

test('a failed check keeps the gate locked and reports the failure', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '500', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await checkButton(page, 'QA пустой').click()
  await expect(removeError(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(recovery(page)).toBeVisible()
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  expect(log.bodies, 'a failed check never issues a mutation').toHaveLength(1)
})

for (const [status, message] of [[401, 'Сессия завершена. Войдите снова.'], [403, 'Нет доступа к этому действию.'], [404, 'Раздел не найден.'], [409, 'Данные изменились. Обновите их перед повтором.']] as const) {
  test(`a definite ${status} rejection keeps the shared wording without a gate`, async ({ page }) => {
    const log: MutationLog = { bodies: [] }
    const reads = { count: 0 }
    await categoryRoute(page, log, () => String(status))
    await topologyRoute(page, reads)
    await mountRemove(page)
    await confirmCategoryDelete(page)
    await expect(removeError(page)).toHaveText(message)
    await expect(recovery(page)).toHaveCount(0)
    expect(log.bodies).toHaveLength(1)
    if (status === 409) expect(reads.count, 'the conflict signals the authoritative readback').toBe(1)
    if (status === 403) {
      // No repeat without current access: revoking the permission removes the trigger itself.
      await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.permissions.value['category.delete'] = false })
      await expect(categoryTrigger(page, 'QA пустой')).toHaveCount(0)
    }
  })
}

test('a definite 503 keeps one deliberate retry that re-issues the same command nonce', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, attempt => (attempt === 1 ? '503' : 'success'))
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await expect(removeError(page)).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(recovery(page)).toHaveCount(0)
  await categoryTrigger(page, 'QA пустой').click()
  await confirmDialog(page).getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText(DONE)
  expect(log.bodies, 'the deliberate retry is exactly one more mutation').toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the definite retry re-issues the same command').toBe(log.bodies[0]!.client_request_id)
})

test('independent gates for two targets render one distinctly labelled recovery each', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '404', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page, 'QA пустой')
  await expect(removeError(page)).toHaveText(UNCONFIRMED)
  await confirmCategoryDelete(page, 'QA второй')
  await expect(gateRows(page)).toHaveCount(2)
  await expect(checkButton(page, 'QA пустой')).toBeVisible()
  await expect(checkButton(page, 'QA второй')).toBeVisible()
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  await expect(replayButton(page, 'QA второй')).toHaveCount(0)
  // Checking one row never unlocks or resolves the other.
  await checkButton(page, 'QA пустой').click()
  await expect(removeError(page)).toHaveText(NOT_PROVEN)
  await expect(replayButton(page, 'QA пустой')).toBeVisible()
  await expect(replayButton(page, 'QA второй')).toHaveCount(0)
  expect(log.bodies, 'checks never re-mutate').toHaveLength(2)
})

test('Escape cancels the destructive confirmation and restores the opener without a mutation', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  const trigger = categoryTrigger(page, 'QA пустой')
  await trigger.click()
  const dialog = confirmDialog(page)
  await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  expect(log.bodies).toHaveLength(0)
})

// Packet 3b review: the destructive recovery and the post-confirm dispatch re-verify the current
// per-kind permission/eligibility against the actual live target, and the owner fences its global
// presentation on every real context change (account and selection), not the account alone.

test('a held destructive confirmation revoked mid-hold cancels without a mutation', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  // A 403-style refresh revokes the per-kind delete permission while the confirmation is held.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.permissions.value['category.delete'] = false })
  await expect(dialog).toBeHidden()
  expect(log.bodies, 'a revoked permission never dispatches, held or not').toHaveLength(0)
  await expect(removeError(page)).toHaveCount(0)
  await expect(page.locator('.topology-action-error')).toHaveCount(0)
})

test('a replay after the permission is revoked never issues a request or shows a mis-targeted confirmation', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, reads, () => '404', { type: 'CATEGORY', id: 'cat-empty' })
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await expect(removeError(page)).toHaveText(UNCONFIRMED)
  await checkButton(page, 'QA пустой').click()
  await expect(removeError(page)).toHaveText(NOT_PROVEN)
  await expect(replayButton(page, 'QA пустой')).toBeVisible()
  // A 403-style refresh revokes the delete permission after the verified missing receipt unlocked the replay.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.permissions.value['category.delete'] = false })
  // Dispatch-fence review: the replay control renders only for an eligible current target, so the revoked
  // row keeps its Check (a receipt read, not permission-gated) and never offers a dead clickable replay.
  await expect(replayButton(page, 'QA пустой')).toHaveCount(0)
  await expect(checkButton(page, 'QA пустой')).toBeVisible()
  await expect(confirmDialog(page)).toHaveCount(0)
  expect(log.bodies, 'a revoked replay never issues a request').toHaveLength(1)
  expect(reads.count, 'a revoked replay never re-reads the receipt').toBe(1)
})

test('a held mutation fenced by a selection move writes no global status or error into the new context', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  const held = await categoryRoute(page, log, () => 'hold-abort')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await held.started
  // The selection moves A→B while the mutation is held, then B→A on the return.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.selected.value = 'chan-voice' })
  held.release()
  await page.waitForTimeout(300)
  await expect(removeError(page)).toHaveCount(0)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  expect((await page.evaluate(() => (window as unknown as { __qa: RemoveQa }).__qa.changed)), 'the fenced outcome never refreshes the moved context').toBe(0)
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.selected.value = 'chan-text' })
  // The origin's gate still guards its origin; the A→B→A return re-surfaces nothing stale.
  await expect(recovery(page)).toBeVisible()
  await expect(removeError(page)).toHaveCount(0)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
})

// Packet 3b dispatch-fence review: the final adjudication and the request start share one synchronous
// continuation, and the owner watch now cancels a held confirmation at the selection move itself, so
// the stale request can never be dispatched into the moved context; the adjudication re-checks the
// selection as a backstop.

test('a selection move between the held confirmation and the confirm click fences the destructive request', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  // The selection context moves while the confirmation is held; the held dialog is canceled at the move, so the confirm click can never land.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.selected.value = 'chan-voice' })
  await expect(dialog).toBeHidden()
  expect(log.bodies, 'a moved selection context never dispatches the stale confirmation').toHaveLength(0)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  await expect(removeError(page)).toHaveCount(0)
})

// Packet 3b review: the final adjudication compares the final selection value with the captured one,
// so a mounted A→B→A during a held confirmation would otherwise pass that equality check. Any real
// move must cancel the held dialog at the first hop; only a fresh explicit confirmation of the
// current context may dispatch.

test('a selection move away and back during a held destructive confirmation cancels the stale dialog and demands a fresh explicit confirmation', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await categoryTrigger(page, 'QA пустой').click()
  const dialog = confirmDialog(page)
  await expect(dialog).toBeVisible()
  // The selection context moves A→B and back B→A, each hop its own render, while the dialog is held.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.selected.value = 'chan-voice' })
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.selected.value = 'chan-text' })
  await expect(dialog).toBeHidden()
  expect(log.bodies, 'a moved-away selection cancels the stale confirmation before any dispatch').toHaveLength(0)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  await expect(removeError(page)).toHaveCount(0)
  // Recovery is a fresh explicit confirmation of the current context, dispatching exactly once.
  await categoryTrigger(page, 'QA пустой').click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.locator('.topology-action-status')).toHaveText(DONE)
  expect(log.bodies, 'the fresh confirmation dispatches exactly once').toHaveLength(1)
  expect(log.bodies[0]).toMatchObject({ expected_revision: 1, confirm_delete: true })
})

test('a settled status does not persist across an account switch with no dialog open', async ({ page }) => {
  const log: MutationLog = { bodies: [] }
  await categoryRoute(page, log, () => 'success')
  await topologyRoute(page, { count: 0 })
  await mountRemove(page)
  await confirmCategoryDelete(page)
  await expect(page.locator('.topology-action-status')).toHaveText(DONE)
  // No dialog is open when the account switches: the settled presentation must not follow.
  await page.evaluate(() => { (window as unknown as { __qa: RemoveQa }).__qa.account.value = 'qa-other' })
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  await expect(removeError(page)).toHaveCount(0)
})