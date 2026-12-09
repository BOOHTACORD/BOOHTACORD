import { expect, test } from '@playwright/test'
import { ACCOUNT, CHANNEL_NAME, COLD_FRAGMENT_URL, GENERATION, MESSAGE_BODY, PARTICIPANT_NAME, REF, TARGET_MESSAGE_ID,
  evidenceFile, prepare, record } from './notification_click_harness'
import { captureOpenedWindows, dispatchClick, installFocusSeam, readFocusCalls, readOpenedUrls } from './notification_click_platform'

test.use({ channel: 'chromium' })
test.skip(({ browserName }) => browserName !== 'chromium', 'Browser test uses Chromium service worker inspection.')

// #668 Web click acceptance on disposable localhost data. Each check drives the real
// notification-sw.js handler and the real application navigation consumer
// (src/workspace/composition/setup.ts) on the real app served at /. The click input is a
// synthetic in-worker notificationclick dispatch (isTrusted=false), not an operating-system
// click; SEAM-1 (focus) and SEAM-2 (openWindow capture) are test-only seams for platform
// window APIs an untrusted event cannot use. No production file is changed. Real Windows
// notification click remains a NOT_RUN physical provider gate (see .out/668-codex-preflight).

test('existing page: the usual notificationclick navigates to the eligible DM conversation and message', async ({ context, page }) => {
  const { harness, worker, card } = await prepare(context, page, 'ok')
  await expect(page).toHaveURL(/#workspace\/channel\/ch-668-text$/)
  const initialUrl = page.url()
  await installFocusSeam(worker)
  const click = await dispatchClick(worker, { ref: REF, generation: GENERATION })
  await expect(page.locator('#direct-message-title')).toHaveText(PARTICIPANT_NAME)
  await expect(page.locator(`[data-message-id="${TARGET_MESSAGE_ID}"]`)).toHaveCount(1)
  await expect(page.getByText(MESSAGE_BODY)).toHaveCount(1)
  await expect(page.locator('#direct-conversation-error')).toHaveCount(0)
  await expect(page.getByText('Не удалось найти сообщение в личной переписке.')).toHaveCount(0)
  expect(click.source).toBe('real-notification-card')
  expect(await readFocusCalls(worker)).toEqual([initialUrl])
  expect(harness.resolveCalls).toEqual([{ ref: REF, generation: GENERATION, account: ACCOUNT }])
  record('existing-page', { card, click, focusCalls: await readFocusCalls(worker), resolveCalls: harness.resolveCalls })
  await page.screenshot({ path: evidenceFile('existing-page-dm-resolved.png'), fullPage: true })
})

test('cold start: the product-generated notification fragment resolves the same DM when no app page exists', async ({ context, page }) => {
  const { harness, worker, card } = await prepare(context, page, 'ok')
  await captureOpenedWindows(worker)
  await page.close()
  const click = await dispatchClick(worker, { ref: REF, generation: GENERATION })
  const opened = await readOpenedUrls(worker)
  expect(click.source).toBe('real-notification-card')
  expect(opened).toEqual([COLD_FRAGMENT_URL])
  const fresh = await context.newPage()
  await fresh.goto(opened[0])
  await expect(fresh.locator('#direct-message-title')).toHaveText(PARTICIPANT_NAME)
  await expect(fresh.locator(`[data-message-id="${TARGET_MESSAGE_ID}"]`)).toHaveCount(1)
  await expect(fresh.getByText(MESSAGE_BODY)).toHaveCount(1)
  await expect(fresh.locator('#direct-conversation-error')).toHaveCount(0)
  expect(fresh.url()).not.toContain('#notification=')
  expect(harness.resolveCalls).toEqual([{ ref: REF, generation: GENERATION, account: ACCOUNT }])
  record('cold-fragment', { card, click, opened, resolveCalls: harness.resolveCalls, finalUrl: fresh.url() })
  await fresh.screenshot({ path: evidenceFile('cold-fragment-dm-resolved.png'), fullPage: true })
})

test('ordinary unavailable reference shows the account fallback', async ({ context, page }) => {
  const { harness, worker, card } = await prepare(context, page, 'not-found')
  await installFocusSeam(worker)
  const click = await dispatchClick(worker, { ref: REF, generation: GENERATION })
  await expect(page.getByText('Уведомление недоступно для текущего аккаунта. Проверьте вход и выбранный сервер.', { exact: true })).toBeVisible()
  expect(harness.resolveCalls).toEqual([{ ref: REF, generation: GENERATION, account: ACCOUNT }])
  record('fallback-not-found', { card, click, resolveCalls: harness.resolveCalls })
  await page.screenshot({ path: evidenceFile('fallback-not-found.png'), fullPage: true })
})

test('removed dialog target shows the stale dialog fallback', async ({ context, page }) => {
  const { harness, worker, card } = await prepare(context, page, 'stale')
  await installFocusSeam(worker)
  const click = await dispatchClick(worker, { ref: REF, generation: GENERATION })
  await expect(page.getByText('Диалог больше недоступен.', { exact: true })).toBeVisible()
  expect(harness.resolveCalls).toEqual([{ ref: REF, generation: GENERATION, account: ACCOUNT }])
  record('fallback-stale-dialog', { card, click, resolveCalls: harness.resolveCalls })
  await page.screenshot({ path: evidenceFile('fallback-stale-dialog.png'), fullPage: true })
})

// Negative control: the identical fixture without the click input must not navigate. The
// positive checks' locators are asserted absent here, so the fixture cannot pass without
// navigation caused by the exact click input through the real handler.
test('negative control: the identical fixture without the click input does not navigate', async ({ context, page }) => {
  const { harness, worker, card } = await prepare(context, page, 'ok')
  await installFocusSeam(worker)
  await page.waitForTimeout(1500)
  await expect(page.locator('.channel-name').filter({ hasText: CHANNEL_NAME }).first()).toBeVisible()
  await expect(page.locator('#direct-message-title')).toHaveCount(0)
  await expect(page.locator(`[data-message-id="${TARGET_MESSAGE_ID}"]`)).toHaveCount(0)
  await expect(page.locator('#direct-conversation-error')).toHaveCount(0)
  expect(harness.resolveCalls).toEqual([])
  expect(await readFocusCalls(worker)).toEqual([])
  record('negative-control-no-click', { card, resolveCalls: harness.resolveCalls })
  await page.screenshot({ path: evidenceFile('negative-control-no-click.png'), fullPage: true })
})