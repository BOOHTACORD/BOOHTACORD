import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import type { MatrixSnapshot } from './screen_matrix_l01_fixture'
import { parsePhasesMode, requireDeclaredRepeats, requirePhasesWindow } from './screen_matrix_l01_phases'
import { runPhasedProfile } from './screen_matrix_l01_phase_runner'
import { actorToken, parseProfileMode, readPlan } from './screen_matrix_l01_plan'
import { analyzeSteady, buildSteadyAttachment, collectSteadySamples, parseSteadySeconds, readActorSamples, requireLoopbackTarget } from './screen_matrix_l01_sampling'
import { runL03Pilot } from './screen_matrix_l03_runner'
import { runTwoRoomPilot } from './screen_matrix_two_room_runner'
import { readL08Membership } from './screen_matrix_l08_plan'
import { runL08Pilot } from './screen_matrix_l08_runner'

// Opt-in matrix probes select a compiled profile before opening any browser context. L08 requires a phased run.

const snapshot = (page: Page): Promise<MatrixSnapshot> => page.evaluate(() => window.screenMatrixL01.snapshot())

const PILOT_TITLES: Record<string, string> = {
  L01: 'L01 matrix pilot: four publishers and ten directed subscriptions present correctly',
  L02: 'L02 matrix pilot: ten publishers and ten exact ring subscriptions present correctly',
  L03: 'L03 matrix pilot: twenty actors and forty two-source fanout edges present correctly',
  L04: 'L04 matrix pilot: twenty actors, ten publishers and twenty directed single-receiver edges present correctly',
  L05: 'L05 matrix pilot: twenty actors all publishing with twenty exact ring subscriptions present correctly',
  L06: 'L06 matrix pilot: thirty actors in two rooms of fifteen with five publishers each and thirty directed single-receiver edges',
  L07: 'L07 matrix pilot: thirty actors in two rooms of fifteen with ten publishers each, hot-audience routing and exact room visibility',
  L08: 'L08 matrix pilot: group rejoin and one hundred source switches per viewer',
}

const selectedProfile = process.env.SCREEN_MATRIX_PROFILE ?? 'L01'
const pilotTitle = Object.hasOwn(PILOT_TITLES, selectedProfile) ? PILOT_TITLES[selectedProfile] : PILOT_TITLES.L01

test(pilotTitle, async ({ browser }, testInfo) => {
  const planPath = process.env.SCREEN_MATRIX_PLAN
  test.skip(!planPath, 'SCREEN_MATRIX_PLAN not provided; opt-in pilot requires the selected profile plan file')
  const url = process.env.SCREEN_SHARE_SFU_URL
  test.skip(!url, 'SCREEN_SHARE_SFU_URL not provided; pilot requires the dedicated loopback fixture')
  const target = requireLoopbackTarget(url ?? '')
  if (selectedProfile === 'L08') {
    if (!parsePhasesMode(process.env.SCREEN_MATRIX_PHASES) || process.env.SCREEN_MATRIX_STEADY_SECONDS !== undefined) throw new Error('L08 requires --profile-phases')
    const membership = readL08Membership(planPath!)
    test.setTimeout((Object.values(membership.phases).reduce((sum, seconds) => sum + seconds, 0) + 180) * 1000)
    await runL08Pilot({ browser, membership, target, testInfo })
    return
  }
  if (selectedProfile === 'L03') {
    await runL03Pilot({ browser, planPath: planPath!, target, testInfo })
    return
  }
  const profile = parseProfileMode(process.env.SCREEN_MATRIX_PROFILE)
  if (profile === 'L06' || profile === 'L07') {
    await runTwoRoomPilot({ browser, planPath: planPath!, target, testInfo, profile })
    return
  }
  const plan = readPlan(planPath!, profile)
  const phasesMode = parsePhasesMode(process.env.SCREEN_MATRIX_PHASES)
  const steadySeconds = parseSteadySeconds(process.env.SCREEN_MATRIX_STEADY_SECONDS)
  if (phasesMode && steadySeconds !== null) throw new Error('SCREEN_MATRIX_PHASES and SCREEN_MATRIX_STEADY_SECONDS are mutually exclusive')
  const phases = phasesMode ? requirePhasesWindow(plan) : null
  const declaredRepeats = phasesMode ? requireDeclaredRepeats(plan) : 0
  const phaseSeconds = phases ? phases.warmup + phases.ramp + phases.steady + phases.cooldown : 0
  test.setTimeout((phaseSeconds + (steadySeconds ?? 0)) * 1000 + 180_000) // bounded 180s setup margin plus only the requested phase or steady window
  const room = `screen-matrix-${profile.toLowerCase()}-${randomUUID()}`
  const contexts: BrowserContext[] = []
  const pages = new Map<string, Page>()
  try {
    for (const member of plan.members) {
      const publishes = plan.publishers.includes(member)
      const subscribeTo = plan.edges.find(([viewer]) => viewer === member)?.[1] ?? null
      const context = await browser.newContext()
      contexts.push(context)
      const page = await context.newPage()
      pages.set(member, page)
      await page.goto('/tests/screen_profile/screen_matrix_l01.html')
      const token = await actorToken(room, member, publishes)
      await page.evaluate(options => window.screenMatrixL01.open(options), { url: target, token, publishes, subscribeTo })
    }
    for (const page of pages.values()) await expect.poll(async () => (await snapshot(page)).connected).toBe(true)
    if (phases) {
      await runPhasedProfile({ plan, profile, phases, declaredRepeats, pages, snapshot: identity => snapshot(pages.get(identity)!), testInfo })
    } else {
      await Promise.all(plan.publishers.map(identity => pages.get(identity)!.evaluate(() => window.screenMatrixL01.publish())))
      for (const [viewer] of plan.edges) await expect.poll(async () => (await snapshot(pages.get(viewer)!)).publicationDiscovered).toBe(true)
      for (const [viewer] of plan.edges) await pages.get(viewer)!.evaluate(() => window.screenMatrixL01.select())
      for (const [viewer] of plan.edges) {
        const page = pages.get(viewer)!
        await expect.poll(async () => (await snapshot(page))).toMatchObject({ subscriptionActive: true, identityMatch: true, sourceMatch: true })
        await expect.poll(async () => (await snapshot(page)).presentedFrameCallbacks).toBeGreaterThan(0)
        await expect.poll(async () => (await snapshot(page)).inboundFramesDecoded).toBeGreaterThan(0)
        await expect.poll(async () => (await snapshot(page)).videoWidth).toBeGreaterThan(0)
      }
      for (const identity of plan.publishers) await expect.poll(async () => (await snapshot(pages.get(identity)!)).outboundFramesEncoded).toBeGreaterThan(0)
      const snapshots = await Promise.all(plan.members.map(member => snapshot(pages.get(member)!)))
      await testInfo.attach('sanitized-receipt', {
        contentType: 'application/json',
        body: JSON.stringify({
          profile, actors: plan.members.length, publishers: plan.publishers.length, subscriptions: plan.edges.length,
          sendersWithEncodedFrames: snapshots.filter(s => s.outboundFramesEncoded > 0).length, viewersPresenting: snapshots.filter(s => s.presentedFrameCallbacks > 0 && s.inboundFramesDecoded > 0).length,
          outcome: 'PILOT_CORRECTNESS_ONLY', loadPhases: 'NOT_RUN', physical: 'NOT_RUN', cpuQuota: 'NOT_RUN', networkQuota: 'NOT_RUN', sloOutcomes: 'NOT_RUN',
        }),
      })
      if (steadySeconds !== null) {
        const senderIndices = plan.publishers.map(publisher => plan.members.indexOf(publisher))
        const readActors = () => readActorSamples(index => snapshot(pages.get(plan.members[index])!), plan.members.length)
        const samples = await collectSteadySamples(readActors, steadySeconds)
        const analysis = analyzeSteady(samples, plan.members.length, senderIndices)
        await testInfo.attach('steady-window-measurement', { contentType: 'application/json', body: JSON.stringify(buildSteadyAttachment(profile, steadySeconds, samples, analysis)) })
        if (analysis.outcome === 'failed') throw new Error(`steady measurement failed: ${analysis.failures.join('; ')}`)
      }
    }
  } finally {
    await Promise.allSettled([...pages.values()].map(page => page.evaluate(() => window.screenMatrixL01.stop())))
    await Promise.allSettled(contexts.map(context => context.close()))
  }
})
