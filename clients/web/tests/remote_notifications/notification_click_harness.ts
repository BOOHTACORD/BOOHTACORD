import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, type BrowserContext, type Page, type Route } from '@playwright/test'
import { activeWorker, registerWorker, showCard } from './notification_click_platform'

const REF = '66866866-8668-4668-8668-668668668668'
const GENERATION = 2
const BINDING_REF = '11111111-1111-4111-8111-111111111111'
export { REF, GENERATION }

// #668 disposable localhost synthetic click fixture. The click input is a synthetic
// in-worker notificationclick dispatch (event.isTrusted=false), never an operating-system
// click, and there is no push provider delivery or subscription. The notification card,
// the product handler in public/notification-sw.js, client matching, postMessage delivery,
// the tap consumer and the workspace navigation are real product code. Two test-only seams
// adapt platform window APIs an untrusted event cannot use; no production file is patched:
//   SEAM-1 installFocusSeam: WindowClient.focus() resolves (recorded) instead of rejecting.
//   SEAM-2 captureOpenedWindows: clients.openWindow() records the product-generated URL
//     and does not open a window; the test navigates the browser to that captured URL.
export const ACCOUNT = 'qa-668-account'
export const DM_CONVERSATION_ID = 'c0ffee00-0000-4000-8000-000000000668'
export const STALE_CONVERSATION_ID = 'deadbeef-0000-4000-8000-000000000999'
export const TARGET_MESSAGE_ID = 'c0ffee00-0000-4000-8000-000000000001'
export const PARTICIPANT_ID = 'a1111111-2222-4333-8444-555555555555'
export const PARTICIPANT_NAME = 'Клиент 668'
export const MESSAGE_BODY = 'Доказательство 668'
export const CHANNEL_NAME = 'Текстовый 668'
export const ORIGIN = 'http://127.0.0.1:5178'
export const EVIDENCE_DIR = fileURLToPath(new URL('../../../../.out/668-qwen-click', import.meta.url))
// The exact cold URL the product handler builds for a routed reference.
export const COLD_FRAGMENT_URL = `${ORIGIN}/#notification=${encodeURIComponent(JSON.stringify({ ref: REF, generation: GENERATION }))}`

export type ResolveBehavior = 'ok' | 'not-found' | 'stale'
export interface ResolveCall { ref: unknown; generation: unknown; account: string | null }
export interface Harness { resolveCalls: ResolveCall[] }

export function evidenceFile(name: string): string { return `${EVIDENCE_DIR}/${name}` }

export function record(name: string, data: unknown): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true })
  writeFileSync(`${EVIDENCE_DIR}/observation-${name}.json`, `${JSON.stringify(data, null, 2)}\n`)
}

const topology = {
  revision: 1,
  categories: [{ id: 'cat-668', name: 'Категория 668', position: 0,
    channels: [{ id: 'ch-668-text', name: CHANNEL_NAME, kind: 'TEXT', position: 0, admission_closed: false, unread_count: 0, mention_count: 0 }] }],
}
const historyMessage = {
  id: TARGET_MESSAGE_ID, direct_message_id: DM_CONVERSATION_ID, author_id: PARTICIPANT_ID,
  client_message_id: 'client-668-1', body: MESSAGE_BODY, created_at: '2026-12-08T12:00:00Z',
  revision: 1, deleted: false, mention_user_ids: [],
}

export async function mockApi(context: BrowserContext, behavior: ResolveBehavior, harness: Harness): Promise<void> {
  await context.route('**/api/v1/**', async (route: Route) => {
    const url = new URL(route.request().url())
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/api/v1/auth/session') return json({ authenticated: true, account_id: ACCOUNT, role: 'MEMBER' })
    if (url.pathname === '/api/v1/channels') return json(topology)
    if (url.pathname === '/api/v1/direct-messages') {
      return json({ direct_messages: behavior === 'stale' ? [] : [{ id: DM_CONVERSATION_ID, other_participant_id: PARTICIPANT_ID,
        other_participant_display_name: PARTICIPANT_NAME, created_at: '2026-12-08T11:00:00Z', unread_count: 1, mention_count: 0 }] })
    }
    if (url.pathname === '/api/v1/notification-references/resolve') {
      const body = route.request().postDataJSON() as Record<string, unknown> | null
      harness.resolveCalls.push({ ref: body?.ref, generation: body?.generation, account: route.request().headers()['x-notification-account'] ?? null })
      if (behavior === 'not-found') return json({ error: { code: 'NOT_FOUND', message: 'Ссылка истекла.' } }, 404)
      return json({ version: 1, kind: 'DM', conversation_id: behavior === 'stale' ? STALE_CONVERSATION_ID : DM_CONVERSATION_ID, message_id: TARGET_MESSAGE_ID })
    }
    if (/^\/api\/v1\/direct-messages\/[^/]+\/messages$/.test(url.pathname)) {
      return json(url.searchParams.has('after') ? { messages: [] } : { messages: [historyMessage] })
    }
    if (/^\/api\/v1\/direct-messages\/[^/]+\/read-cursor$/.test(url.pathname)) {
      return json({ direct_message_id: DM_CONVERSATION_ID, message_id: TARGET_MESSAGE_ID, message_created_at: '2026-12-08T12:00:00Z' })
    }
    return json({ error: { code: 'UNAVAILABLE', message: 'QA 668 недоступен.' } }, 503)
  })
}

export async function openWorkspace(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.locator('.app-frame')).toBeVisible()
  await expect(page.locator('.channel-name').filter({ hasText: CHANNEL_NAME }).first()).toBeVisible()
}

export async function prepare(context: BrowserContext, page: Page, behavior: ResolveBehavior) {
  const harness: Harness = { resolveCalls: [] }
  await context.grantPermissions(['notifications'], { origin: ORIGIN })
  await mockApi(context, behavior, harness)
  await openWorkspace(page)
  await registerWorker(page)
  const worker = await activeWorker(context)
  const card = await showCard(page, { ref: REF, generation: GENERATION, binding_ref: BINDING_REF })
  return { harness, worker, card }
}