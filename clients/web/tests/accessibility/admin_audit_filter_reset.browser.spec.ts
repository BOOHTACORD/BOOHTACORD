import { expect, test } from '@playwright/test'
import { auditBody, auditEvent, mountAuditShell } from './audit_load_fixture'
import { assertLabelParity } from './guild_settings_fixture'

// The actual audit filter reset on the real admin shell: «Сбросить фильтры» appears only while
// the scope/date/type/actor drafts are active, renders through the shared secondary
// ActionButton without any busy semantics and stays a purely local command — one
// update:filters {scope:'all'} clears all four drafts, restores the results line and removes
// the trigger with no additional GET. Because the activated trigger disappears with the
// filters, Enter, Space and pointer activations return the focus to the always-mounted enabled
// scope select, but only when focus actually fell to the body after the DOM update; an
// unrelated focus is never stolen.

const events = [
  auditEvent({ id: 'a1', event_type: 'CHANNEL_RENAMED', created_at: '2026-10-04T10:00:00Z', actor_user_id: 'u-1', actor_display_name: 'Егор' }),
  auditEvent({ id: 'a2', event_type: 'VOICE_LEASE_KICKED', created_at: '2026-10-03T18:00:00Z', actor_user_id: 'u-2', actor_display_name: 'Мария' }),
  auditEvent({ id: 'a3', event_type: 'CHANNEL_CREATED', created_at: '2026-10-02T12:00:00Z' }),
]

test('the filter reset clears scope, dates, type and actor locally and returns focus to the scope select', async ({ page }) => {
  let reads = 0
  await page.route('**/api/v1/admin/audit?*', async route => { reads++; await route.fulfill({ status: 200, contentType: 'application/json', body: auditBody(events) }) })
  await mountAuditShell(page)
  const scope = page.getByLabel('Область')
  const from = page.getByLabel('С даты')
  const to = page.getByLabel('По дату')
  const type = page.getByLabel('Действие')
  const actor = page.getByLabel('Инициатор')
  const reset = page.getByRole('button', { name: 'Сбросить фильтры', exact: true })
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(reset).toHaveCount(0)
  await scope.selectOption('admin')
  await from.fill('2026-10-01')
  await to.fill('2026-10-31')
  await type.selectOption('CHANNEL_RENAMED')
  await actor.selectOption('u-1')
  await expect(page.getByText('Показано: 1 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(reset).toHaveCount(1)
  await expect(reset).toHaveClass(/action-button--secondary/)
  await expect(reset).not.toHaveAttribute('aria-busy')
  await assertLabelParity(reset, 'audit filter reset')
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect(reset).toHaveCount(0)
  await expect(scope).toHaveValue('all')
  await expect(from).toHaveValue('')
  await expect(to).toHaveValue('')
  await expect(type).toHaveValue('')
  await expect(actor).toHaveValue('')
  await expect(page.getByText('Показано: 3 из 3 загруженных', { exact: true })).toBeVisible()
  await expect(scope).toBeFocused()
  await scope.selectOption('voice')
  await from.fill('2026-10-05')
  await expect(reset).toHaveCount(1)
  await reset.focus()
  await page.keyboard.press('Space')
  await expect(reset).toHaveCount(0)
  await expect(scope).toHaveValue('all')
  await expect(from).toHaveValue('')
  await expect(scope).toBeFocused()
  await type.selectOption('CHANNEL_RENAMED')
  await actor.selectOption('u-1')
  await expect(page.getByText('Показано: 1 из 3 загруженных', { exact: true })).toBeVisible()
  await reset.click()
  await expect(reset).toHaveCount(0)
  await expect(scope).toHaveValue('all')
  await expect(type).toHaveValue('')
  await expect(actor).toHaveValue('')
  await expect(scope).toBeFocused()
  await scope.selectOption('admin')
  await actor.selectOption('u-1')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await reset.evaluate(element => (element as HTMLButtonElement).click())
  await expect(reset).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement === document.body), 'an unfocused reset steals no focus').toBe(true)
  expect(reads, 'all four activations stay local: the initial GET is the only request').toBe(1)
})