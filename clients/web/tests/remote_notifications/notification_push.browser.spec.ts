import { expect, test, type Page } from '@playwright/test'
import { registerWorker } from './notification_click_platform'

test.use({ channel: 'chromium' })
test.skip(({ browserName }) => browserName !== 'chromium', 'Push delivery uses the Chromium DevTools protocol.')

const FIXTURE = '/tests/remote_notifications/fixture.html'
const TITLED = 'Новое личное сообщение'
const NEUTRAL = 'Уведомление BOOHTACORD'
const ACCOUNT_A = { scope: 'qa668-scope-account-a', binding_ref: 'qa668-binding-account-a', notification_ref: 'qa668-push-account-a-0001', group_ref: 'qa668-group-account-a', generation: 1 }
const ACCOUNT_B = { scope: 'qa668-scope-account-b', binding_ref: 'qa668-binding-account-b', notification_ref: 'qa668-push-account-b-0002', group_ref: 'qa668-group-account-b', generation: 2 }
const pushPayload = (account: typeof ACCOUNT_A) => ({ version: 1, template: 'direct_message', binding_ref: account.binding_ref, notification_ref: account.notification_ref, group_ref: account.group_ref, generation: account.generation, expires_at: new Date(Date.now() + 3_600_000).toISOString() })

async function bridge(page: Page, input: Record<string, unknown>) {
  return page.evaluate(async (request) => {
    const { workerRequest } = await import('/src/notification/remote_push/bridge.ts')
    return workerRequest(await navigator.serviceWorker.ready, request)
  }, input)
}

async function cards(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const list = await registration.getNotifications()
    return list.map((item) => ({ title: item.title, tag: item.tag, silent: item.silent, data: item.data }))
  })
}

// Inject the upstream message through Chromium's local DevTools protocol. The service worker,
// IndexedDB, message-channel bridge and notification cards are the actual browser implementations.
test('native push: typed card, silent same-group replay, rotation leaves the stale binding neutral', async ({ context, page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  await context.grantPermissions(['notifications'], { origin })
  await page.goto(FIXTURE)
  const cdp = await context.newCDPSession(page)
  let registrationId = ''
  cdp.on('ServiceWorker.workerRegistrationUpdated', (event: { registrations: { registrationId: string; scopeURL: string; isDeleted: boolean }[] }) => {
    for (const item of event.registrations) {
      const scope = new URL(item.scopeURL)
      if (!item.isDeleted && scope.origin === origin && scope.pathname === '/') registrationId = item.registrationId
    }
  })
  await cdp.send('ServiceWorker.enable')
  await registerWorker(page)
  await expect.poll(() => registrationId, { timeout: 15_000 }).toBeTruthy()
  const deliver = (payload: unknown) => cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data: JSON.stringify(payload) })

  // Synthetic binding for account A through the public bridge; the returned epoch fences every write.
  const read = await bridge(page, { type: 'READ' })
  expect(read.ok).toBe(true)
  const bound = await bridge(page, { type: 'SET', expectedEpoch: read.record?.epoch ?? 0, state: { scope: ACCOUNT_A.scope, binding: ACCOUNT_A.binding_ref, generation: ACCOUNT_A.generation, active: true } })
  expect(bound.ok).toBe(true)
  expect(bound.record?.epoch).toBe((read.record?.epoch ?? 0) + 1)
  expect(bound.record?.binding).toBe(ACCOUNT_A.binding_ref)

  // Active binding: exactly one real typed card carrying the opaque ref, binding and generation.
  const first = pushPayload(ACCOUNT_A)
  await deliver(first)
  await expect.poll(() => cards(page), { timeout: 10_000 }).toEqual([{ title: TITLED, tag: `boohtacord:${ACCOUNT_A.group_ref}`, silent: false, data: { ref: ACCOUNT_A.notification_ref, generation: ACCOUNT_A.generation, binding_ref: ACCOUNT_A.binding_ref } }])

  // Replay of the same push while a second controlled same-origin tab exists: same group, silent.
  const second = await context.newPage()
  await second.goto(FIXTURE)
  await registerWorker(second)
  await deliver(first)
  await expect.poll(() => cards(second), { timeout: 10_000 }).toEqual([{ title: TITLED, tag: `boohtacord:${ACCOUNT_A.group_ref}`, silent: true, data: { ref: ACCOUNT_A.notification_ref, generation: ACCOUNT_A.generation, binding_ref: ACCOUNT_A.binding_ref } }])

  // Rotation from the second tab: CLEAR the old scope (the worker closes its cards and reconciles
  // the pending revoke because no push subscription exists), then SET the new binding fenced by
  // the freshly read epoch.
  const current = await bridge(second, { type: 'READ' })
  const cleared = await bridge(second, { type: 'CLEAR', scope: ACCOUNT_A.scope, expectedEpoch: current.record!.epoch })
  expect(cleared.ok).toBe(true)
  const rotated = await bridge(second, { type: 'READ' })
  const rebinding = await bridge(second, { type: 'SET', expectedEpoch: rotated.record!.epoch, state: { scope: ACCOUNT_B.scope, binding: ACCOUNT_B.binding_ref, generation: ACCOUNT_B.generation, active: true } })
  expect(rebinding.ok).toBe(true)
  expect(rebinding.record?.binding).toBe(ACCOUNT_B.binding_ref)
  await expect.poll(() => cards(second), { timeout: 10_000 }).toEqual([])

  // The still-valid old-binding payload is now stale: one neutral card with empty data and no
  // card belonging to the old account.
  await deliver(first)
  await expect.poll(() => cards(second), { timeout: 10_000 }).toEqual([{ title: NEUTRAL, tag: 'boohtacord-generic', silent: false, data: {} }])
  expect((await cards(second)).filter((item) => item.data.binding_ref === ACCOUNT_A.binding_ref)).toHaveLength(0)

  // The new binding still gets its own typed card next to the neutral one.
  await deliver(pushPayload(ACCOUNT_B))
  await expect.poll(async () => (await cards(second)).find((item) => item.tag === `boohtacord:${ACCOUNT_B.group_ref}`), { timeout: 10_000 }).toEqual({ title: TITLED, tag: `boohtacord:${ACCOUNT_B.group_ref}`, silent: false, data: { ref: ACCOUNT_B.notification_ref, generation: ACCOUNT_B.generation, binding_ref: ACCOUNT_B.binding_ref } })
  const observed = await cards(second)
  expect(observed).toHaveLength(2)
  expect(observed.filter((item) => JSON.stringify(item.data).includes(ACCOUNT_A.binding_ref) || JSON.stringify(item.data).includes(ACCOUNT_A.notification_ref))).toHaveLength(0)
})
