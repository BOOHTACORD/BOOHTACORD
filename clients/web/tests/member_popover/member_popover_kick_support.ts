import { expect, type Page, type Route } from '@playwright/test'

const KICK_ROUTE = '**/admin/accounts/qa-owner/voice-kick'
const ROSTER_ROUTE = '**/voice/participants'

export interface KickTestContext {
  noteKick(): void
  profileGets(): number
  kickPosts(): number
  rosterGets(): number
  confirmations(): string[]
  acceptConfirmations(value: boolean): void
  rosterTargetPresent(present: boolean): void
  rosterUnavailable(): void
  rosterRoomMissing(): void
}

export async function openProfile(page: Page, name = 'owner'): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^Профиль: ${name} ·`) }).click()
  await expect(page.getByRole('dialog', { name: 'Профиль участника' })).toBeVisible()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

export async function setupKickTest(page: Page): Promise<KickTestContext> {
  let profileGets = 0
  let kickPosts = 0
  let rosterGets = 0
  let targetPresent = true
  let rosterFails = false
  let roomMissing = false
  const confirmations: string[] = []
  let accept = true
  page.on('dialog', (dialog) => { confirmations.push(dialog.message()); void (accept ? dialog.accept() : dialog.dismiss()) })
  await page.route('**/members/qa-*', async (route) => {
    profileGets += 1
    const name = route.request().url().split('/qa-')[1]
    await route.fulfill({ json: { user_id: `qa-${name}`, login: name, display_name: name, role: 'MEMBER', presence: 'online' } })
  })
  await page.route(ROSTER_ROUTE, async (route) => {
    rosterGets += 1
    if (rosterFails) { await route.fulfill({ status: 503, json: { error: { message: 'Состав голосовых каналов недоступен.' } } }); return }
    if (roomMissing) { await route.fulfill({ json: { channels: [] } }); return }
    const participants = targetPresent
      ? [{ account_id: 'qa-owner', display_name: 'owner', microphone_muted: false, screen_sharing: false }]
      : [{ account_id: 'qa-member', display_name: 'member', microphone_muted: false, screen_sharing: false }]
    await route.fulfill({ json: { channels: [{ channel_id: 'qa-voice', participants }] } })
  })
  return {
    noteKick: () => { kickPosts += 1 },
    profileGets: () => profileGets,
    kickPosts: () => kickPosts,
    rosterGets: () => rosterGets,
    confirmations: () => confirmations,
    acceptConfirmations: (value: boolean) => { accept = value },
    rosterTargetPresent: (present: boolean) => { targetPresent = present },
    rosterUnavailable: () => { rosterFails = true },
    rosterRoomMissing: () => { roomMissing = true },
  }
}

export async function routeKick(page: Page, context: KickTestContext, respond: (route: Route) => Promise<void>): Promise<void> {
  await page.route(KICK_ROUTE, async (route) => { context.noteKick(); await respond(route) })
}

export async function setOwnerInVoice(page: Page, value: boolean): Promise<void> {
  await page.evaluate((visible: boolean) => {
    (window as unknown as { __qaSetOwnerInVoice?: (value: boolean) => void }).__qaSetOwnerInVoice?.(visible)
  }, value)
}

export async function setAccountID(page: Page, value: string | undefined): Promise<void> {
  await page.evaluate((account: string | undefined) => {
    (window as unknown as { __qaSetAccountID?: (value: string | undefined) => void }).__qaSetAccountID?.(account)
  }, value)
}

export async function setVoiceChannel(page: Page, id: string): Promise<void> {
  await page.evaluate((channelId: string) => {
    (window as unknown as { __qaSetVoiceChannel?: (value: { id: string; name: string; kind: 'VOICE'; position: number; admissionClosed: boolean }) => void })
      .__qaSetVoiceChannel?.({ id: channelId, name: `Канал ${channelId}`, kind: 'VOICE', position: 0, admissionClosed: false })
  }, id)
}

export async function changeSession(page: Page, accountId: string, sessionId: string): Promise<void> {
  await page.evaluate(([account, session]: [string, string]) => {
    (window as unknown as { __qaChangeSession?: (accountId: string, sessionId: string) => void }).__qaChangeSession?.(account, session)
  }, [accountId, sessionId])
}