// L06/L07 two-room pilot entry: opens one fixture actor per member against its own fresh room
// token and its one prescribed local source, proves the exact fourteen visible room peers in
// native Chromium before playback, then shares the L01 stats sampler and phase runner; scoped
// cleanup stays in finally and no identity list leaves the fixture.
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test'
import type { MatrixSnapshot } from './screen_matrix_l01_fixture'
import { actorToken } from './screen_matrix_l01_plan'
import { runPhasedProfile } from './screen_matrix_l01_phase_runner'
import { parsePhasesMode, requireDeclaredRepeats, requirePhasesWindow } from './screen_matrix_l01_phases'
import { analyzeSteady, buildSteadyAttachment, collectSteadySamples, parseSteadySeconds, readActorSamples } from './screen_matrix_l01_sampling'
import { readTwoRoomPlan, twoRoomNames, type TwoRoomPlan, type TwoRoomProfileId } from './screen_matrix_two_room_plan'

export type TwoRoomPilotOptions = { browser: Browser; planPath: string; target: string; testInfo: TestInfo; profile: TwoRoomProfileId }

export async function runTwoRoomPilot(options: TwoRoomPilotOptions): Promise<void> {
  const { browser, planPath, target, testInfo, profile } = options
  const plan = readTwoRoomPlan(planPath, profile)
  const phasesMode = parsePhasesMode(process.env.SCREEN_MATRIX_PHASES)
  const steadySeconds = parseSteadySeconds(process.env.SCREEN_MATRIX_STEADY_SECONDS)
  if (phasesMode && steadySeconds !== null) throw new Error('SCREEN_MATRIX_PHASES and SCREEN_MATRIX_STEADY_SECONDS are mutually exclusive')
  const phases = phasesMode ? requirePhasesWindow(plan) : null
  const declaredRepeats = phasesMode ? requireDeclaredRepeats(plan) : 0
  const phaseSeconds = phases ? phases.warmup + phases.ramp + phases.steady + phases.cooldown : 0
  test.setTimeout((phaseSeconds + (steadySeconds ?? 0)) * 1000 + 180_000)
  const roomNames = twoRoomNames(profile, randomUUID())
  const snapshot = (page: Page): Promise<MatrixSnapshot> => page.evaluate(() => window.screenMatrixL01.snapshot())
  const contexts: BrowserContext[] = []
  const pages = new Map<string, Page>()
  try {
    for (const member of plan.members) {
      const context = await browser.newContext()
      contexts.push(context)
      const page = await context.newPage()
      pages.set(member, page)
      await page.goto('/tests/screen_profile/screen_matrix_l01.html')
    }
    for (const member of plan.members) {
      const room = plan.roomOfMember.get(member)!
      const publishes = plan.rooms[room].publishers.includes(member)
      const subscribeTo = plan.edges.find(([viewer]) => viewer === member)![1]
      const open = { url: target, token: await actorToken(roomNames[room], member, publishes), publishes, subscribeTo }
      await pages.get(member)!.evaluate(payload => window.screenMatrixL01.open(payload), open)
    }
    for (const page of pages.values()) await expect.poll(async () => (await snapshot(page)).connected).toBe(true)
    const visibility = await verifyRoomPeers(plan, pages)
    await testInfo.attach('two-room-plan', { contentType: 'application/json', body: JSON.stringify({ profile: plan.profile, scenario: plan.scenario, rooms: plan.rooms.length, expectedPeers: plan.rooms[0].members.length - 1, viewerHistogram: plan.viewerHistogram, unassignedSources: plan.unassignedSources }) })
    await testInfo.attach('two-room-visibility', { contentType: 'application/json', body: JSON.stringify(visibility) })
    if (visibility.outcome === 'failed') throw new Error(`room visibility check failed: ${visibility.failures.join('; ')}`)
    if (phases) {
      await runPhasedProfile({ plan, profile, phases, declaredRepeats, pages, snapshot: identity => snapshot(pages.get(identity)!), testInfo })
    } else {
      await runTwoRoomFastProfile({ plan, pages, snapshot, steadySeconds, testInfo })
    }
  } finally {
    await Promise.allSettled([...pages.values()].map(page => page.evaluate(() => window.screenMatrixL01.stop())))
    await Promise.allSettled(contexts.map(context => context.close()))
  }
}

// The cross-room proof reads participant counts and compares actual visible remote identities
// against the exact fourteen assigned room peers per actor, retrying briefly while the SFU
// delivers state; only sanitized counts leave the fixture.
async function verifyRoomPeers(plan: TwoRoomPlan, pages: Map<string, Page>) {
  const read = async () => Promise.all(plan.members.map(async (member, actor) => {
    const room = plan.roomOfMember.get(member)!
    const expectedPeers = plan.rooms[room].members.filter(other => other !== member)
    const visibility = await pages.get(member)!.evaluate(peers => window.screenMatrixL01.remoteVisibility(peers), expectedPeers)
    return { actor, room, ...visibility }
  }))
  const deadline = performance.now() + 60_000
  let rows = await read()
  while (rows.some(row => !row.matched) && performance.now() < deadline) {
    await new Promise<void>(resolve => setTimeout(resolve, 250))
    rows = await read()
  }
  const failures = rows.filter(row => !row.matched).map(row => `actor ${row.actor} sees ${row.visibleRemote} of ${row.expectedRemote} expected peers (unexpected ${row.unexpectedRemote}, missing ${row.missingRemote})`)
  return { outcome: failures.length === 0 ? 'passed' : 'failed', failures, actors: rows }
}

async function runTwoRoomFastProfile(options: { plan: TwoRoomPlan; pages: Map<string, Page>; snapshot: (page: Page) => Promise<MatrixSnapshot>; steadySeconds: number | null; testInfo: TestInfo }) {
  const { plan, pages, snapshot, steadySeconds, testInfo } = options
  await Promise.all(plan.publishers.map(identity => pages.get(identity)!.evaluate(() => window.screenMatrixL01.publish())))
  for (const [viewer] of plan.edges) {
    const page = pages.get(viewer)!
    await expect.poll(async () => (await snapshot(page)).publicationDiscovered, { timeout: 60_000 }).toBe(true)
    await page.evaluate(() => window.screenMatrixL01.select())
  }
  for (const [viewer] of plan.edges) {
    const page = pages.get(viewer)!
    await expect.poll(async () => (await snapshot(page))).toMatchObject({ subscriptionActive: true, identityMatch: true, sourceMatch: true })
    await expect.poll(async () => (await snapshot(page)).presentedFrameCallbacks).toBeGreaterThan(0)
    await expect.poll(async () => (await snapshot(page)).inboundFramesDecoded).toBeGreaterThan(0)
    await expect.poll(async () => (await snapshot(page)).videoWidth).toBeGreaterThan(0)
  }
  for (const identity of plan.publishers) await expect.poll(async () => (await snapshot(pages.get(identity)!)).outboundFramesEncoded).toBeGreaterThan(0)
  const senders = await Promise.all(plan.publishers.map(async (identity, index) => {
    const snap = await snapshot(pages.get(identity)!)
    return { sender: index, room: plan.roomOfMember.get(identity)!, connected: snap.connected, outboundFramesEncoded: snap.outboundFramesEncoded }
  }))
  await testInfo.attach('two-room-fast-receipt', { contentType: 'application/json', body: JSON.stringify({
    profile: plan.profile, scenario: plan.scenario, actors: plan.members.length, rooms: plan.rooms.length,
    publishers: plan.publishers.length, subscriptions: plan.edges.length, senders,
    sendersWithEncodedFrames: senders.filter(sender => sender.outboundFramesEncoded > 0).length,
    viewerHistogram: plan.viewerHistogram, unassignedSources: plan.unassignedSources,
    outcome: 'PILOT_CORRECTNESS_ONLY', loadPhases: 'NOT_RUN', physical: 'NOT_RUN', cpuQuota: 'NOT_RUN', networkQuota: 'NOT_RUN', sloOutcomes: 'NOT_RUN',
  }) })
  if (steadySeconds !== null) {
    const readActors = () => readActorSamples(index => snapshot(pages.get(plan.members[index])!), plan.members.length)
    const samples = await collectSteadySamples(readActors, steadySeconds)
    const senderIndices = plan.publishers.map(publisher => plan.members.indexOf(publisher))
    const analysis = analyzeSteady(samples, plan.members.length, senderIndices)
    await testInfo.attach('steady-window-measurement', { contentType: 'application/json', body: JSON.stringify({ ...buildSteadyAttachment(plan.profile, steadySeconds, samples, analysis), scenario: plan.scenario }) })
    if (analysis.outcome === 'failed') throw new Error(`steady measurement failed: ${analysis.failures.join('; ')}`)
  }
}