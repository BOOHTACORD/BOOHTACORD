import { expect, test, type Page } from '@playwright/test'

// Issue #956 U15 B packet 3a: the member topology create command owns its attempt/gate contract on
// the real mounted form. A lost response is an explicitly unconfirmed outcome that gates only its
// own actor+intent: the primary submit stays inert (no new nonce, no blind duplicate), the explicit
// «Проверить результат команды» check reads the actor's own command receipt (GET
// /api/v1/topology-commands/{clientRequestID}) — a proving receipt confirms the gate, a missing
// receipt never proves non-execution and keeps it — and «Повторить ту же команду» re-issues the
// identical admitted command (same nonce), which the backend's atomic receipt+resource commit makes
// safe. A same-named resource in a refreshed topology never resolves the gate (no false proof from
// duplicate names), an account switch fences the held create (a late outcome guards its origin and
// presents nothing into the new context), and a gate survives close/reopen and kind changes. The
// standalone mount mirrors the real owner's changed→refresh wiring with a counted GET /channels.
// Packet 3a-create-affordance: «Повторить ту же команду» is rendered only once the verified
// missing receipt permits it — the shared ActionButton carries no disabled styling, so a locked
// control looked identical to an enabled one and visually offered a forbidden replay; before the
// verified missing receipt the recovery row offers «Проверить результат команды» alone.

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const ACCEPTED = 'Изменение принято. Обновляем каналы.'

const categoryPermissions = { 'category.create': true, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': false, 'channel.voice.delete': false }
const channelPermissions = { 'category.create': false, 'category.delete': false, 'channel.text.create': true, 'channel.text.delete': false, 'channel.voice.create': true, 'channel.voice.delete': false }

interface CreateQa {
  account: { value: string }
  topology: { value: { revision: number; categories: Array<Record<string, unknown>> } }
  permissions: { value: Record<string, boolean> }
  changed: number
}

const qa = (page: Page) => page.evaluate(() => {
  const handle = (window as unknown as { __qa?: CreateQa }).__qa!
  return { account: handle.account.value, changed: handle.changed }
})

async function mountCreate(page: Page, permissions: typeof categoryPermissions, withCategory = false): Promise<void> {
  await page.setViewportSize({ width: 1363, height: 936 })
  await page.goto('/')
  await page.evaluate(async ({ permissions, withCategory }) => {
    const { createApp, h, ref, createPinia } = await import('/tests/browser_runtime/fixture_dependencies.ts')
    const { default: Actions } = await import('/src/channel/member_topology/ChannelTopologyActions.vue')
    document.body.innerHTML = '<div id="mount"></div>'
    const categories = withCategory ? [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [] }] : []
    const account = ref('qa-fixture')
    const topology = ref({ revision: 1, categories })
    const permissionsState = ref({ ...permissions })
    const handle = window as unknown as { __qa?: CreateQa }
    handle.__qa = { account, topology, permissions: permissionsState, changed: 0 }
    createApp({
      render: () => h(Actions, {
        accountId: account.value, voicePresence: null, topology: topology.value, permissions: permissionsState.value,
        onChanged: () => { handle.__qa!.changed++; void fetch('/api/v1/channels') },
      }),
    }).use(createPinia()).mount('#mount')
  }, { permissions, withCategory })
}

interface PostLog { bodies: Array<Record<string, unknown>> }

async function postRoute(page: Page, log: PostLog, mode: (attempt: number) => 'abort' | '503' | '403' | '409' | '201' | 'held'): Promise<{ release: () => void; started: Promise<void> }> {
  let attempt = 0
  let startedResolve!: () => void
  let releaseRoute!: () => void
  const started = new Promise<void>(resolve => { startedResolve = resolve })
  const held = new Promise<void>(resolve => { releaseRoute = resolve })
  await page.route('**/api/v1/categories', async route => {
    attempt++
    log.bodies.push(route.request().postDataJSON() as Record<string, unknown>)
    const outcome = mode(attempt)
    // 'held' parks the request until release(), then falls through to the 201 path below so the
    // success tail (close + refresh) actually runs; every other non-201 outcome is fulfilled as-is.
    if (outcome === 'held') { startedResolve(); await held }
    if (outcome === 'abort') { await route.abort(); return }
    if (outcome !== '201' && outcome !== 'held') { await route.fulfill({ status: Number(outcome), contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE', message: `Fixture HTTP ${outcome}` } }) }); return }
    const nonce = (route.request().postDataJSON() as { client_request_id: string }).client_request_id
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: nonce, topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-9', state: 'ACTIVE' } }) })
  })
  return { release: releaseRoute, started }
}

function receiptRoute(page: Page, mode: (reads: number) => '404' | '200', reads: { count: number }): Promise<void> {
  return page.route('**/api/v1/topology-commands/**', route => {
    reads.count++
    if (mode(reads.count) === '404') return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'COMMAND_NOT_FOUND', message: 'Результат команды не найден' } }) })
    const nonce = new URL(route.request().url()).pathname.split('/').pop()!
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ client_request_id: nonce, topology_revision: 2, result: { client_request_id: nonce, operation: 'CATEGORY_CREATE', resource_id: 'category-9', resource_type: 'CATEGORY', state: 'ACTIVE', topology_revision: 2 } }) })
  })
}

function topologyRoute(page: Page, reads: { count: number }): Promise<void> {
  return page.route('**/api/v1/channels', route => {
    reads.count++
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 2, categories: [] }) })
  })
}

const checkButton = (page: Page) => page.getByRole('button', { name: 'Проверить результат команды', exact: true })
const replayButton = (page: Page) => page.getByRole('button', { name: 'Повторить ту же команду', exact: true })
const submitButton = (page: Page) => page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('button', { name: 'Создать раздел', exact: true })
const nameField = (page: Page) => page.getByLabel('Название раздела')

async function openSectionDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeVisible()
}

test('a held create issues exactly one mutation against duplicate activations', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  const held = await postRoute(page, log, () => 'held')
  const reads = { count: 0 }
  await topologyRoute(page, reads)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA held')
  await nameField(page).press('Enter')
  await held.started
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('button', { name: 'Создаём…' })).toBeDisabled()
  await nameField(page).press('Enter')
  // The busy swap reserves the accessible name «Создаём…», so the duplicate activation targets the
  // stable submit control rather than the transient label.
  await dialog.locator('button[type="submit"]').dispatchEvent('click')
  held.release()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  expect(log.bodies, 'duplicate activations never issue a second mutation').toHaveLength(1)
  expect(reads.count, 'the success tail refreshes exactly once').toBe(1)
})

test('a lost response gates the intent behind an explicit check and a safe same-command replay', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, attempt => (attempt === 1 ? 'abort' : '201'))
  const reads = { count: 0 }
  await receiptRoute(page, () => '404', reads)
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA гейт')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText(UNCONFIRMED)
  await expect(submitButton(page)).toBeDisabled()
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await submitButton(page).dispatchEvent('click')
  await page.waitForTimeout(200)
  expect(log.bodies, 'the gated primary command is inert against a synthetic activation').toHaveLength(1)
  // Packet 3a-create-affordance: before the verified missing receipt the recovery row offers Check
  // alone — the replay control is not rendered at all, so no visually identical forbidden replay
  // exists; the command-level guard in create.replay still refuses a synthetic call.
  await expect(page.locator('.topology-create-recovery').getByRole('button')).toHaveCount(1)
  await expect(replayButton(page)).toHaveCount(0)
  expect(reads.count, 'no receipt read happens without the explicit check').toBe(0)
  await checkButton(page).click()
  await expect(dialog.getByRole('alert')).toHaveText(NOT_PROVEN)
  expect(reads.count, 'the explicit check reads the actor command receipt exactly once').toBe(1)
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await expect(replayButton(page)).toBeVisible()
  expect(log.bodies, 'a missing receipt never triggers a replay by itself').toHaveLength(1)
  await replayButton(page).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  expect(log.bodies, 'the replay is exactly one more mutation').toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the replay re-issues the identical admitted command').toBe(log.bodies[0]!.client_request_id)
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
  expect(topology.count, 'the confirmation tail refreshes the topology exactly once').toBe(1)
})

test('the replay affordance is absent until the verified missing receipt and a failed check keeps Check alone', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, attempt => (attempt === 1 ? 'abort' : '201'))
  const reads = { count: 0 }
  // Read 1 fails (500 on the receipt GET — a failed check never unlocks a replay); reads 2+ come
  // back missing (404 — only then is the explicit same-command replay offered).
  await page.route('**/api/v1/topology-commands/**', route => {
    reads.count++
    if (reads.count === 1) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'FIXTURE', message: 'Fixture HTTP 500' } }) })
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'COMMAND_NOT_FOUND', message: 'Результат команды не найден' } }) })
  })
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA аффорданс')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText(UNCONFIRMED)
  // Unknown outcome: Check is the only recovery control — no visually identical forbidden replay.
  await expect(page.locator('.topology-create-recovery').getByRole('button')).toHaveCount(1)
  await expect(replayButton(page)).toHaveCount(0)
  // Failed check: still Check alone, and no extra POST or replay.
  await checkButton(page).click()
  await page.waitForTimeout(200)
  expect(reads.count, 'the failed check reads the receipt once').toBe(1)
  await expect(replayButton(page)).toHaveCount(0)
  await expect(checkButton(page)).toBeVisible()
  expect(log.bodies, 'a failed check never issues a mutation').toHaveLength(1)
  // Verified missing receipt: the explicit same-nonce replay is now the offered recovery.
  await checkButton(page).click()
  await expect(dialog.getByRole('alert')).toHaveText(NOT_PROVEN)
  expect(reads.count, 'the missing-receipt check reads the receipt a second time').toBe(2)
  await expect(page.locator('.topology-create-recovery').getByRole('button')).toHaveCount(2)
  await expect(replayButton(page)).toBeVisible()
  expect(log.bodies, 'the missing receipt never triggers a replay by itself').toHaveLength(1)
  await replayButton(page).click()
  await expect(dialog).toBeHidden()
  expect(log.bodies, 'the replay is exactly one more mutation').toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the replay re-issues the identical admitted command').toBe(log.bodies[0]!.client_request_id)
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
  expect(topology.count, 'the confirmation tail refreshes the topology exactly once').toBe(1)
})

test('a proving receipt read confirms without re-mutating', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, () => '200', reads)
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA подтверждён')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText(UNCONFIRMED)
  await checkButton(page).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
  expect(log.bodies, 'a proven command is never re-mutated').toHaveLength(1)
  expect(reads.count, 'the proving check is exactly one receipt read').toBe(1)
  expect(topology.count, 'the confirmation tail refreshes exactly once').toBe(1)
})

test('a same-tick account switch before the submit tick fences the activation with zero mutations', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, () => '201')
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA гонка')
  // The activation and the account switch land in the same tick, before submit's first await resolves.
  await page.evaluate(() => {
    const handle = (window as unknown as { __qa: CreateQa }).__qa
    const form = document.querySelector('form.topology-dialog') as HTMLFormElement
    form.requestSubmit()
    handle.account.value = 'qa-other'
  })
  await page.waitForTimeout(300)
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  await expect(page.locator('.topology-action-error')).toHaveText('Учетная запись изменилась. Диалог закрыт.')
  expect(log.bodies, 'the old activation never dispatches after the account moved in the same tick').toHaveLength(0)
  expect(topology.count, 'the fenced activation never refreshes the moved context').toBe(0)
  await expect(page.getByRole('button', { name: 'Создать раздел или канал', exact: true })).toBeFocused()
})

test('an account switch fences the held create and the returning origin keeps its gate', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  let attempt = 0
  let startedResolve!: () => void
  let releaseRoute!: () => void
  const started = new Promise<void>(resolve => { startedResolve = resolve })
  const held = new Promise<void>(resolve => { releaseRoute = resolve })
  await page.route('**/api/v1/categories', async route => {
    attempt++
    log.bodies.push(route.request().postDataJSON() as Record<string, unknown>)
    if (attempt === 1) { startedResolve(); await held; await route.abort(); return }
    const nonce = (route.request().postDataJSON() as { client_request_id: string }).client_request_id
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: nonce, topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-9', state: 'ACTIVE' } }) })
  })
  const reads = { count: 0 }
  await receiptRoute(page, () => '404', reads)
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA аккаунт')
  await nameField(page).press('Enter')
  await started
  await page.evaluate(() => { const handle = (window as unknown as { __qa: CreateQa }).__qa; handle.account.value = 'qa-other' })
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  releaseRoute()
  await page.waitForTimeout(300)
  await expect(page.locator('.topology-action-error')).toHaveText('Учетная запись изменилась. Диалог закрыт.')
  expect(log.bodies, 'the switched-away account issues no further mutation').toHaveLength(1)
  await page.evaluate(() => { const handle = (window as unknown as { __qa: CreateQa }).__qa; handle.account.value = 'qa-fixture' })
  await openSectionDialog(page)
  await nameField(page).fill('QA аккаунт')
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await expect(submitButton(page)).toBeDisabled()
  // Packet 3a-create-affordance: the survived gate offers Check alone — the replay control is
  // not rendered until the verified missing receipt permits it.
  await expect(replayButton(page)).toHaveCount(0)
  expect(log.bodies, 'reopening and retyping never blind-duplicates the gated intent').toHaveLength(1)
  // Packet 3a review: the returning origin must run the receipt check first; only the verified
  // missing receipt unlocks the deliberate same-command replay.
  await checkButton(page).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('alert')).toHaveText(NOT_PROVEN)
  expect(reads.count, 'the returning check reads the actor command receipt exactly once').toBe(1)
  await expect(replayButton(page)).toBeVisible()
  await replayButton(page).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  expect(log.bodies).toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the returning origin replays its own admitted command').toBe(log.bodies[0]!.client_request_id)
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
})

test('a gate survives dialog close and reopen', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, attempt => (attempt === 1 ? 'abort' : '201'))
  const reads = { count: 0 }
  await receiptRoute(page, () => '404', reads)
  await topologyRoute(page, { count: 0 })
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA переоткрытие')
  await nameField(page).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('alert')).toHaveText(UNCONFIRMED)
  await page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  await openSectionDialog(page)
  await nameField(page).fill('QA переоткрытие')
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await expect(submitButton(page)).toBeDisabled()
  // Packet 3a-create-affordance: the survived gate offers Check alone — the replay control is
  // not rendered until the verified missing receipt permits it.
  await expect(replayButton(page)).toHaveCount(0)
  expect(log.bodies).toHaveLength(1)
  // Packet 3a review: the survived gate still requires the verified check before any replay.
  await checkButton(page).click()
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('alert')).toHaveText(NOT_PROVEN)
  await expect(replayButton(page)).toBeVisible()
  await replayButton(page).click()
  await expect(page.locator('.topology-action-status')).toHaveText(CONFIRMED)
})

test('a definite 503 keeps the draft and the deliberate retry re-issues the same command nonce', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, attempt => (attempt === 1 ? '503' : '201'))
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA 503')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText('Сервис временно не отвечает. Попробуйте позже.')
  await expect(nameField(page)).toHaveValue('QA 503')
  await expect(submitButton(page)).toBeEnabled()
  await expect(page.locator('.topology-create-recovery')).toHaveCount(0)
  await submitButton(page).click()
  await expect(dialog).toBeHidden()
  expect(log.bodies, 'the deliberate retry is exactly one more mutation').toHaveLength(2)
  expect(log.bodies[1]!.client_request_id, 'the definite retry re-issues the same command').toBe(log.bodies[0]!.client_request_id)
  await expect(page.locator('.topology-action-status')).toHaveText(ACCEPTED)
  expect(topology.count).toBe(1)
})

test('a 403 keeps the draft with no gate and no recovery controls', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, () => '403')
  await topologyRoute(page, { count: 0 })
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA 403')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText('Нет доступа к этому действию.')
  await expect(nameField(page)).toHaveValue('QA 403')
  await expect(submitButton(page)).toBeEnabled()
  await expect(page.locator('.topology-create-recovery')).toHaveCount(0)
  expect(log.bodies).toHaveLength(1)
  // Packet 3a review: the 403 permission refresh can revoke the selected kind; the retry must be
  // gated early against the real per-kind permissions — the draft stays, but nothing blind-repeats.
  await page.evaluate(() => { (window as unknown as { __qa: CreateQa }).__qa.permissions.value['category.create'] = false })
  await submitButton(page).click()
  await expect(dialog.getByRole('alert')).toHaveText('Недостаточно прав для выбранного типа.')
  await expect(nameField(page)).toHaveValue('QA 403')
  expect(log.bodies, 'a revoked kind never blind-repeats').toHaveLength(1)
})

test('a 409 keeps the draft and signals the authoritative topology readback', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, () => '409')
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA 409')
  await nameField(page).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Создать раздел', exact: true })
  await expect(dialog.getByRole('alert')).toHaveText('Данные изменились. Обновите их перед повтором.')
  await expect(nameField(page)).toHaveValue('QA 409')
  expect((await qa(page)).changed, 'the conflict signals the authoritative readback').toBe(1)
  expect(topology.count).toBe(1)
  expect(log.bodies).toHaveLength(1)
})

test('a same-named resource in a refreshed topology never resolves the gate', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  await postRoute(page, log, () => 'abort')
  const reads = { count: 0 }
  await receiptRoute(page, () => '404', reads)
  await topologyRoute(page, { count: 0 })
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA дубль')
  await nameField(page).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true }).getByRole('alert')).toHaveText(UNCONFIRMED)
  await page.evaluate(() => {
    const handle = (window as unknown as { __qa: CreateQa }).__qa
    handle.topology.value = { revision: 2, categories: [{ id: 'qa-category', name: 'QA раздел', position: 0, channels: [{ id: 'qa-other', name: 'QA дубль', kind: 'TEXT', position: 0, admissionClosed: false }] }] }
  })
  await page.waitForTimeout(200)
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await expect(submitButton(page)).toBeDisabled()
  expect(reads.count, 'a visible same-named resource never triggers a receipt read by itself').toBe(0)
  expect(log.bodies, 'a visible same-named resource never re-mutates').toHaveLength(1)
})

test('a late success of the old account never touches the new context', async ({ page }) => {
  let attempt = 0
  let startedResolve!: () => void
  let releaseRoute!: () => void
  const started = new Promise<void>(resolve => { startedResolve = resolve })
  const held = new Promise<void>(resolve => { releaseRoute = resolve })
  const log: PostLog = { bodies: [] }
  await page.route('**/api/v1/categories', async route => {
    attempt++
    log.bodies.push(route.request().postDataJSON() as Record<string, unknown>)
    startedResolve()
    await held
    const nonce = (route.request().postDataJSON() as { client_request_id: string }).client_request_id
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ client_request_id: nonce, topology_revision: 2, result: { resource_type: 'CATEGORY', resource_id: 'category-9', state: 'ACTIVE' } }) })
  })
  const topology = { count: 0 }
  await topologyRoute(page, topology)
  await mountCreate(page, categoryPermissions)
  await openSectionDialog(page)
  await nameField(page).fill('QA поздний')
  await nameField(page).press('Enter')
  await started
  await page.evaluate(() => { const handle = (window as unknown as { __qa: CreateQa }).__qa; handle.account.value = 'qa-other' })
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  releaseRoute()
  await page.waitForTimeout(300)
  await expect(page.locator('.topology-action-status')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Создать раздел', exact: true })).toBeHidden()
  expect((await qa(page)).changed, 'a late success never refreshes the new context').toBe(0)
  expect(topology.count).toBe(0)
})

test('a kind change separates the gate and returning to the gated kind resurfaces it', async ({ page }) => {
  const log: PostLog = { bodies: [] }
  let attempt = 0
  await page.route('**/api/v1/categories/qa-category/channels', async route => {
    attempt++
    log.bodies.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.abort()
  })
  await mountCreate(page, channelPermissions, true)
  await page.getByRole('button', { name: 'Создать раздел или канал', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Создать канал', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Название канала').fill('QA вид')
  await dialog.getByLabel('Название канала').press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText(UNCONFIRMED)
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await dialog.getByRole('button', { name: 'Голосовой', exact: true }).click()
  await expect(page.locator('.topology-create-recovery')).toBeHidden()
  await expect(dialog.getByRole('button', { name: 'Создать канал', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Текстовый', exact: true }).click()
  await expect(page.locator('.topology-create-recovery')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Создать канал', exact: true })).toBeDisabled()
  expect(log.bodies, 'a kind change never blind-duplicates the gated intent').toHaveLength(1)
  expect(log.bodies[0]!.kind).toBe('TEXT')
})