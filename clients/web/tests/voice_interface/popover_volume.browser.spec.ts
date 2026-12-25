// Popover-surface volume regressions on the real packet-1 guarded stack: the voice_interface
// fixture's ?members variant wires WorkspaceMembersPanel to createParticipantVolumeSurfaceActions
// over the same controls the card route uses, so the render-bound token contract is exercised
// through MemberPopover exactly as the production member route wires it.
import { expect, test, type Page } from '@playwright/test'

// The open popover must state the truth when its rendered row no longer matches the current
// roster stamp (replaced session or advanced owner scope): disabled family + reopen reason.
const STALE_REASON = 'Настройки громкости устарели — закройте и откройте профиль заново, чтобы настроить их.'

interface QaGainEvent { id: string; percent: number }

async function openMembersFixture(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/**', route => {
    const url = route.request().url()
    if (url.includes('/avatar')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#278b82"/></svg>' })
    if (url.includes('/members/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user_id: 'peer', login: 'peer', display_name: 'Тестовый участник', role: 'MEMBER', presence: 'online' }) })
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await page.goto('/tests/voice_interface/fixture.html?members')
  await expect(page.getByTestId('members-panel')).toBeVisible()
  await expect(page.locator('.members-voice-roster').getByRole('button', { name: /Профиль: Тестовый участник/ })).toBeVisible()
}

async function openOwnerProfile(page: Page): Promise<void> {
  await page.locator('.members-voice-roster').getByRole('button', { name: /Профиль: Тестовый участник/ }).click()
  await expect(page.getByTestId('member-popover')).toBeVisible()
  await expect(page.getByTestId('member-popover').locator('.participant-volume-controls')).toBeVisible()
}

async function setPopoverSlider(page: Page, value: string): Promise<void> {
  await page.getByTestId('member-popover').getByRole('slider').evaluate((element, next) => {
    (element as HTMLInputElement).value = next
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

async function gainEvents(page: Page): Promise<QaGainEvent[]> {
  return page.evaluate(() => (window as unknown as { __voiceFixture: { gainEvents: QaGainEvent[] } }).__voiceFixture.gainEvents)
}

async function flushAndReadStored(page: Page, key: string): Promise<string | undefined> {
  await page.evaluate(() => (window as unknown as { __voiceFixture: { flushVolumes: () => void } }).__voiceFixture.flushVolumes())
  return page.evaluate((storedKey: string) => (window as unknown as { __voiceFixture: { storedVolumes: Map<string, string> } }).__voiceFixture.storedVolumes.get(storedKey), key)
}

function patchRoster(page: Page, participants: Record<string, unknown>[]): Promise<void> {
  return page.evaluate((value: Record<string, unknown>[]) => (window as unknown as { __voiceFixture: { patch: (patch: Record<string, unknown>) => void } }).__voiceFixture.patch({ voiceVolumeParticipants: value }), participants)
}

test('a retained callback from the rendered popover never targets the newly selected account', async ({ page }) => {
  await openMembersFixture(page)
  await patchRoster(page, [
    { id: 'peer', accountId: 'peer', name: 'Тестовый участник', microphoneMuted: false, speaking: false, volume: 100 },
    { id: 'peer-2', accountId: 'peer-2', name: 'Другой участник', microphoneMuted: false, speaking: false, volume: 100 },
  ])
  await openOwnerProfile(page)
  await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('.member-popover input[type="range"]')!
    ;(window as unknown as { __qaRetainedSlider?: HTMLInputElement }).__qaRetainedSlider = slider
  })
  // Close the first profile, then select the second account.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('member-popover')).toHaveCount(0)
  await page.locator('.members-voice-roster').getByRole('button', { name: /Профиль: Другой участник/ }).click()
  await expect(page.getByTestId('member-popover').getByRole('slider')).toBeVisible()
  // The callback retained from the first rendered popover fires while the second account is selected: it must never reach B.
  await page.evaluate(() => {
    const slider = (window as unknown as { __qaRetainedSlider: HTMLInputElement }).__qaRetainedSlider
    slider.value = '135'
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect((await gainEvents(page)).filter(event => event.percent === 135)).toEqual([])
  expect(await flushAndReadStored(page, 'voice-volume:v2:self')).toBeUndefined()
  // The switched selection's own fresh target is admitted.
  await setPopoverSlider(page, '90')
  expect((await gainEvents(page)).filter(event => event.percent === 90)).toEqual([{ id: 'peer-2', percent: 90 }])
})

test('a session replaced under the open popover disables the stale family until a fresh open', async ({ page }) => {
  await openMembersFixture(page)
  await openOwnerProfile(page)
  await patchRoster(page, [{ id: 'peer-2', accountId: 'peer', name: 'Тестовый участник', microphoneMuted: false, speaking: false, volume: 100 }])
  // The popover stays open on the same account, but the row it rendered has moved to a new session.
  const popover = page.getByTestId('member-popover')
  await expect(popover.getByRole('slider')).toBeVisible()
  // The stale family is exactly disabled with an honest reopen reason — never a silent no-op the slider can move through.
  await expect(popover.getByRole('slider')).toBeDisabled()
  await expect(popover.getByRole('button', { name: 'Приглушить для меня' })).toBeDisabled()
  await expect(popover.getByRole('button', { name: 'Сбросить 100%' })).toBeDisabled()
  await expect(popover.locator('p.participant-volume-reason[role="status"]')).toHaveText(STALE_REASON)
  // Synthetic input on the disabled slider still reaches nothing: zero gain writes, zero storage.
  const gainBefore = (await gainEvents(page)).length
  await setPopoverSlider(page, '135')
  expect((await gainEvents(page)).length).toBe(gainBefore)
  expect(await flushAndReadStored(page, 'voice-volume:v2:self')).toBeUndefined()
  // A fresh open re-admits the family, and the retained level applies to the new session row.
  await page.keyboard.press('Escape')
  await openOwnerProfile(page)
  const slider = popover.getByRole('slider')
  await expect(slider).toBeEnabled()
  await expect(slider).toHaveValue('100')
  await expect(popover.locator('p.participant-volume-reason')).toHaveCount(0)
  await setPopoverSlider(page, '135')
  expect((await gainEvents(page)).filter(event => event.percent === 135)).toEqual([{ id: 'peer-2', percent: 135 }])
  const stored = await flushAndReadStored(page, 'voice-volume:v2:self')
  expect(stored).toBeDefined()
  expect(JSON.parse(stored!)).toMatchObject({ volumes: { peer: { participant: 135 } } })
})

test('a viewer switch disables the rendered popover family until it is reopened under the new epoch', async ({ page }) => {
  await openMembersFixture(page)
  await openOwnerProfile(page)
  await page.evaluate(async () => {
    await (window as unknown as { __voiceFixture: { switchViewer: (accountId: string) => Promise<void> } }).__voiceFixture.switchViewer('other')
  })
  // The same account is still selected, so the popover stays open, but its rendered row predates the new epoch.
  const popover = page.getByTestId('member-popover')
  await expect(popover.getByRole('slider')).toBeVisible()
  await expect(popover.getByRole('slider')).toBeDisabled()
  await expect(popover.getByRole('button', { name: 'Приглушить для меня' })).toBeDisabled()
  await expect(popover.getByRole('button', { name: 'Сбросить 100%' })).toBeDisabled()
  await expect(popover.locator('p.participant-volume-reason[role="status"]')).toHaveText(STALE_REASON)
  const gainBefore = (await gainEvents(page)).length
  await setPopoverSlider(page, '135')
  expect((await gainEvents(page)).length).toBe(gainBefore)
  expect(await flushAndReadStored(page, 'voice-volume:v2:other')).toBeUndefined()
  // Reopening renders a fresh row under the new viewer, and the action is admitted.
  await page.keyboard.press('Escape')
  await openOwnerProfile(page)
  await expect(popover.getByRole('slider')).toBeEnabled()
  await setPopoverSlider(page, '135')
  expect((await gainEvents(page)).filter(event => event.percent === 135)).toEqual([{ id: 'peer', percent: 135 }])
  const stored = await flushAndReadStored(page, 'voice-volume:v2:other')
  expect(stored).toBeDefined()
  expect(JSON.parse(stored!)).toMatchObject({ volumes: { peer: { participant: 135 } } })
})