import type { BrowserContext, Page } from '@playwright/test'

export type NotificationWorker = ReturnType<BrowserContext['serviceWorkers']>[number]

export async function registerWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { pushWorker } = await import('/src/notification/remote_push/bridge.ts')
    await pushWorker()
  })
  await page.reload()
  // SW-to-page message delivery requires the page to be controlled by the worker.
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null)
}

export async function activeWorker(context: BrowserContext): Promise<NotificationWorker> {
  const deadline = Date.now() + 15_000
  for (;;) {
    const [worker] = context.serviceWorkers()
    if (worker) return worker
    if (Date.now() > deadline) throw new Error('The browser context has no service worker target.')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

export async function showCard(page: Page, card: { ref: string; generation: number; binding_ref: string }): Promise<{ shown: boolean; detail: string }> {
  return page.evaluate(async (data) => {
    try {
      const registration = await navigator.serviceWorker.ready
      await registration.showNotification('Новое личное сообщение', { icon: '/favicon.png', tag: 'boohtacord:qa-668-group', data })
      const cards = await registration.getNotifications()
      return { shown: true, detail: `${cards.length} card(s) after showNotification` }
    } catch (cause) {
      return { shown: false, detail: cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause) }
    }
  }, card)
}

// SEAM-1 (test-only): the product matchAll result keeps real clients and real postMessage;
// only focus() is replaced by a recording no-op, because the platform rejects focus for an
// untrusted synthetic event (InvalidAccessError). A trusted OS click needs no seam.
export async function installFocusSeam(worker: NotificationWorker): Promise<void> {
  await worker.evaluate(() => {
    const scope = self as unknown as { clients: { matchAll(options: unknown): Promise<Record<string, unknown>[]> }; __qa668?: { focusCalls: string[] } }
    scope.__qa668 = { focusCalls: [] }
    const realMatchAll = scope.clients.matchAll.bind(scope.clients)
    scope.clients.matchAll = async (options: unknown) => {
      const clients = await realMatchAll(options)
      for (const client of clients) client.focus = async () => { scope.__qa668!.focusCalls.push(String(client.url)) }
      return clients
    }
  })
}

export async function readFocusCalls(worker: NotificationWorker): Promise<string[]> {
  return worker.evaluate(() => (self as unknown as { __qa668?: { focusCalls: string[] } }).__qa668?.focusCalls ?? [])
}

// SEAM-2 (test-only): records the exact URL the product cold branch generates and does not
// open a window; the test feeds that captured product-generated URL to the browser itself.
export async function captureOpenedWindows(worker: NotificationWorker): Promise<void> {
  await worker.evaluate(() => {
    const scope = self as unknown as { clients: { openWindow(url: string): Promise<unknown> }; __qa668?: { openedUrls: string[] } }
    scope.__qa668 = scope.__qa668 ?? { focusCalls: [], openedUrls: [] }
    scope.clients.openWindow = async (url: string) => { scope.__qa668!.openedUrls.push(url) }
  })
}

export async function readOpenedUrls(worker: NotificationWorker): Promise<string[]> {
  return worker.evaluate(() => (self as unknown as { __qa668?: { openedUrls: string[] } }).__qa668?.openedUrls ?? [])
}

// Dispatches the usual notificationclick event inside the real worker. The event itself is
// synthetic (isTrusted=false); the notification object is the real card created above when
// available, and the handler, client matching, focus/postMessage/openWindow below the event
// are the real product code.
export async function dispatchClick(worker: NotificationWorker, reference: { ref: string; generation: number }): Promise<{ source: string; cards: number }> {
  return worker.evaluate(async (data) => {
    const scope = self as unknown as { registration: { getNotifications(): Promise<Notification[]> } }
    const cards = await scope.registration.getNotifications()
    const card = cards.find((item) => item.data && (item.data as Record<string, unknown>).ref === data.ref)
    const notification = card ?? { data: { ref: data.ref, generation: data.generation }, close() {} }
    const event = new ExtendableEvent('notificationclick')
    Object.defineProperty(event, 'notification', { value: notification, configurable: true })
    self.dispatchEvent(event)
    return { source: card ? 'real-notification-card' : 'synthetic-stub', cards: cards.length }
  }, reference)
}
