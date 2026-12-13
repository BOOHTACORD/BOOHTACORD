import { randomUUID } from 'node:crypto'
import { AccessToken } from 'livekit-server-sdk'
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import type { SmokeSnapshot } from './screen_share_sfu/types'

// Bounded local QA pilot (not a capacity or throughput measurement): one publisher and one viewer in
// one randomized disposable room over a synthetic canvas, real LiveKit SDK in real Chromium contexts.
// The publisher stops, then republishes on the same identity and token; the retained viewer must
// discover the new publication and begin playback after selecting it explicitly.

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

// One fresh snapshot per poll attempt: presented and decoded counters must strictly advance above
// the baseline while the live subscription and track state stay healthy.
async function requireProgression(viewer: Page, baseline: SmokeSnapshot, phase: string) {
  await expect.poll(async () => {
    const state = await snapshot(viewer)
    return {
      subscriptionActive: state.subscriptionActive,
      activeVideoTracks: state.activeVideoTracks,
      presentedAdvanced: state.presentedFrameCallbacks > baseline.presentedFrameCallbacks,
      decodedAdvanced: state.inboundFramesDecoded > baseline.inboundFramesDecoded,
    }
  }, { message: `viewer stalled during ${phase}` })
    .toEqual({ subscriptionActive: true, activeVideoTracks: 1, presentedAdvanced: true, decodedAdvanced: true })
}

test('one viewer keeps its session while the publisher stops and republishes on the same identity', async ({ browser }) => {
  const target = process.env.SCREEN_SHARE_SFU_URL
  test.skip(!target, 'SCREEN_SHARE_SFU_URL not provided; the republish pilot requires the dedicated loopback fixture')
  test.setTimeout(60_000)
  const url = requireLoopbackTarget(target ?? '')
  const room = `screen-republish-${randomUUID()}`
  const [publisherToken, viewerToken] = await Promise.all([roomToken(room, 'publisher'), roomToken(room, 'viewer')])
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
    const publisher = await launch(publisherToken, 'publisher')
    // Sequential launch: no pending launch can outlive the finally cleanup.
    const viewer = await launch(viewerToken, 'viewer')

    await publisher.evaluate(() => window.screenShareSfuSmoke.publishSynthetic())
    await expect.poll(async () => (await snapshot(viewer)).publicationDiscovered).toBe(true)
    await expect.poll(async () => (await snapshot(viewer))).toMatchObject({ subscriptionActive: false, activeVideoTracks: 0 })
    await viewer.evaluate(() => window.screenShareSfuSmoke.select())
    await expect.poll(async () => (await snapshot(viewer))).toMatchObject({ subscriptionActive: true, activeVideoTracks: 1 })
    await expect.poll(async () => (await snapshot(viewer)).inboundFramesDecoded).toBeGreaterThan(0)
    await requireProgression(viewer, await snapshot(viewer), 'first publication progression')

    // Stop only the publisher; the viewer page and room session stay untouched throughout.
    await publisher.evaluate(() => window.screenShareSfuSmoke.stop())
    await expect
      .poll(async () => (await snapshot(viewer)))
      .toMatchObject({
        publisherRemoved: true, publicationDiscovered: false, subscriptionActive: false,
        activeVideoTracks: 0, inboundFramesDecoded: 0,
      })
    const stoppedSnapshot = await snapshot(viewer)

    // Same token, so the same room-scoped publisher identity rejoins and republishes.
    await publisher.evaluate(({ url, token }) => window.screenShareSfuSmoke.open(url, token, 'publisher'), { url, token: publisherToken })
    await publisher.evaluate(() => window.screenShareSfuSmoke.publishSynthetic())
    await expect
      .poll(async () => (await snapshot(viewer)))
      .toMatchObject({ publicationDiscovered: true, subscriptionActive: false, activeVideoTracks: 0 })
    await viewer.evaluate(() => window.screenShareSfuSmoke.select())
    await requireProgression(viewer, stoppedSnapshot, 'republished progression')
  } finally {
    // Every opened context is cleaned even on partial setup; close failures must not mask the result.
    await Promise.allSettled(contexts.map((context) => context.close()))
  }
})
