import { randomUUID } from 'node:crypto'
import { AccessToken } from 'livekit-server-sdk'
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import type { SmokeSnapshot } from './screen_share_sfu/types'

// Bounded local QA pilot (not a capacity, FPS, or throughput measurement): exactly one publisher
// and three viewers -- four actors, the hard cap -- in one randomized disposable room, over a
// synthetic canvas only, using the real LiveKit SDK in real Chromium contexts with no doubles.
// The dedicated fixture is ephemeral; no production or external origins are permitted.

const VIEWERS = 3

function requireLoopbackTarget(value: string) {
  let target: URL
  try {
    target = new URL(value)
  } catch {
    throw new Error('SCREEN_SHARE_SFU_URL must be set explicitly to a ws://127.0.0.1:<port> URL')
  }
  if (target.protocol !== 'ws:' || target.hostname !== '127.0.0.1' || !target.port) {
    throw new Error('SCREEN_SHARE_SFU_URL must be ws://127.0.0.1 with an explicit port; no external origins')
  }
  return value
}

async function roomToken(room: string, role: 'publisher' | 'viewer') {
  // Room-scoped, short-lived (2m) token carrying the minimum grant for the role.
  const value = new AccessToken('devkey', 'secret', { identity: `${role}-${randomUUID()}`, ttl: '2m' })
  value.addGrant({ roomJoin: true, room, canPublish: role === 'publisher', canPublishData: false, canSubscribe: role === 'viewer' })
  return value.toJwt()
}

const snapshot = (page: Page): Promise<SmokeSnapshot> => page.evaluate(() => window.screenShareSfuSmoke.snapshot())

// One fresh snapshot per poll attempt: both counters must strictly advance above the baseline while
// the live subscription and track state stay healthy. Context is receiver index and phase, never identities.
async function requireProgression(viewer: Page, index: number, phase: string, baseline: SmokeSnapshot) {
  await expect.poll(async () => {
    const state = await snapshot(viewer)
    return {
      subscriptionActive: state.subscriptionActive,
      activeVideoTracks: state.activeVideoTracks,
      presentedAdvanced: state.presentedFrameCallbacks > baseline.presentedFrameCallbacks,
      decodedAdvanced: state.inboundFramesDecoded > baseline.inboundFramesDecoded,
    }
  }, { message: `viewer ${index} stalled during ${phase}` })
    .toEqual({ subscriptionActive: true, activeVideoTracks: 1, presentedAdvanced: true, decodedAdvanced: true })
}

test('one publisher fans out synthetic canvas to three viewers that present, decode, and clean up', async ({ browser }) => {
  const target = process.env.SCREEN_SHARE_SFU_URL
  test.skip(!target, 'SCREEN_SHARE_SFU_URL not provided; the fanout pilot requires the dedicated loopback fixture')
  // Explicit bounded 90s deadline for this pilot.
  test.setTimeout(90_000)
  const url = requireLoopbackTarget(target ?? '')
  const room = `screen-fanout-${randomUUID()}`
  const tokens = await Promise.all([
    roomToken(room, 'publisher'),
    ...Array.from({ length: VIEWERS }, () => roomToken(room, 'viewer')),
  ])
  const contexts: BrowserContext[] = []
  try {
    const launch = async (token: string, role: 'publisher' | 'viewer') => {
      const context = await browser.newContext()
      contexts.push(context)
      const page = await context.newPage()
      await page.goto('/tests/screen_profile/screen_share_sfu.html')
      await page.evaluate(({ url, token, role }) => window.screenShareSfuSmoke.open(url, token, role), { url, token, role })
      return page
    }
    const publisher = await launch(tokens[0], 'publisher')
    // Sequential launches: no pending launch can outlive the finally cleanup.
    const viewers: Page[] = []
    for (const token of tokens.slice(1)) {
      viewers.push(await launch(token, 'viewer'))
    }
    await publisher.evaluate(() => window.screenShareSfuSmoke.publishSynthetic())

    for (const viewer of viewers) {
      await expect.poll(async () => (await snapshot(viewer)).publicationDiscovered).toBe(true)
      expect(await snapshot(viewer)).toMatchObject({ subscriptionActive: false, activeVideoTracks: 0, presentedFrameCallbacks: 0 })
    }

    await Promise.all(viewers.map((viewer) => viewer.evaluate(() => window.screenShareSfuSmoke.select())))
    for (const viewer of viewers) {
      await expect.poll(async () => (await snapshot(viewer))).toMatchObject({ subscriptionActive: true, activeVideoTracks: 1 })
      await expect.poll(async () => (await snapshot(viewer)).presentedFrameCallbacks).toBeGreaterThan(0)
      await expect.poll(async () => (await snapshot(viewer)).inboundFramesDecoded).toBeGreaterThan(0)
    }
    await expect.poll(async () => (await snapshot(publisher)).outboundFramesEncoded).toBeGreaterThan(0)

    const initialBaselines = await Promise.all(viewers.map(snapshot))
    for (const [index, baseline] of initialBaselines.entries()) {
      await requireProgression(viewers[index], index, 'initial progression', baseline)
    }

    const [dropped, ...kept] = viewers
    await dropped.evaluate(() => window.screenShareSfuSmoke.unselect())
    await expect.poll(async () => (await snapshot(dropped))).toMatchObject({ subscriptionActive: false, activeVideoTracks: 0 })
    const keptBaselines = await Promise.all(kept.map(snapshot))
    // Viewer 0 was dropped, so kept viewers carry original indices offset + 1.
    for (const [offset, baseline] of keptBaselines.entries()) {
      await requireProgression(kept[offset], offset + 1, 'post-deselect progression', baseline)
    }

    await publisher.evaluate(() => window.screenShareSfuSmoke.stop())
    for (const viewer of viewers) {
      await expect.poll(async () => (await snapshot(viewer)).publisherRemoved).toBe(true)
    }
    await Promise.all(viewers.map((viewer) => viewer.evaluate(() => window.screenShareSfuSmoke.stop())))
    for (const viewer of viewers) {
      expect(await snapshot(viewer)).toMatchObject({ publicationDiscovered: false, activeVideoTracks: 0, subscriptionActive: false })
    }
  } finally {
    // Every opened context is cleaned even on partial setup; close failures must not mask the result.
    await Promise.allSettled(contexts.map((context) => context.close()))
  }
})