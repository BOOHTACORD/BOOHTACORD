// L03 fanout pilot entry: loads the exact plan, opens one fixture actor per member against its
// two prescribed sources, verifies both simultaneous edges, then runs fast/steady or phased mode.
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test'
import type { MatrixOpenOptions } from './screen_matrix_l01_fixture'
import { actorToken, type Plan } from './screen_matrix_l01_plan'
import { parsePhasesMode, requireDeclaredRepeats, requirePhasesWindow } from './screen_matrix_l01_phases'
import { collectSteadySamples, parseSteadySeconds } from './screen_matrix_l01_sampling'
import { actorSnapshot, analyzeL03, buildL03FastReceipt, buildL03Measurement, edgeSnapshot, rowReaderFor } from './screen_matrix_l03_measurement'
import { readL03Plan } from './screen_matrix_l03_plan'
import { runL03PhasedProfile } from './screen_matrix_l03_phase_runner'

export type L03PilotOptions = { browser: Browser; planPath: string; target: string; testInfo: TestInfo }

export async function runL03Pilot(options: L03PilotOptions): Promise<void> {
  const { browser, planPath, target, testInfo } = options
  const plan = readL03Plan(planPath)
  const phasesMode = parsePhasesMode(process.env.SCREEN_MATRIX_PHASES)
  const steadySeconds = parseSteadySeconds(process.env.SCREEN_MATRIX_STEADY_SECONDS)
  if (phasesMode && steadySeconds !== null) throw new Error('SCREEN_MATRIX_PHASES and SCREEN_MATRIX_STEADY_SECONDS are mutually exclusive')
  const phases = phasesMode ? requirePhasesWindow(plan) : null
  const declaredRepeats = phasesMode ? requireDeclaredRepeats(plan) : 0
  const phaseSeconds = phases ? phases.warmup + phases.ramp + phases.steady + phases.cooldown : 0
  test.setTimeout((phaseSeconds + (steadySeconds ?? 0)) * 1000 + 180_000)
  const room = `screen-matrix-l03-${randomUUID()}`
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
      const publishes = plan.publishers.includes(member)
      const open: MatrixOpenOptions = { url: target, token: await actorToken(room, member, publishes), publishes, subscribeToSources: plan.edges.filter(edge => edge[0] === member).map(([, source]) => source) }
      await pages.get(member)!.evaluate(payload => window.screenMatrixL01.open(payload), open)
    }
    for (const page of pages.values()) await expect.poll(async () => (await actorSnapshot(page)).connected).toBe(true)
    if (phases) await runL03PhasedProfile({ plan, phases, declaredRepeats, pages, testInfo })
    else await runL03FastProfile({ plan, pages, steadySeconds, testInfo })
  } finally {
    await Promise.allSettled([...pages.values()].map(page => page.evaluate(() => window.screenMatrixL01.stop())))
    await Promise.allSettled(contexts.map(context => context.close()))
  }
}

async function runL03FastProfile(options: { plan: Plan; pages: Map<string, Page>; steadySeconds: number | null; testInfo: TestInfo }) {
  const { plan, pages, steadySeconds, testInfo } = options
  await Promise.all(plan.publishers.map(identity => pages.get(identity)!.evaluate(() => window.screenMatrixL01.publish())))
  for (const [viewer, source] of plan.edges) {
    const page = pages.get(viewer)!
    await expect.poll(async () => (await edgeSnapshot(page, source)).publicationDiscovered, { timeout: 60_000 }).toBe(true)
    await page.evaluate(src => window.screenMatrixL01.selectSource(src), source)
  }
  for (const [viewer, source] of plan.edges) {
    const page = pages.get(viewer)!
    await expect.poll(async () => {
      const snap = await edgeSnapshot(page, source)
      return snap.subscriptionActive && snap.identityMatch && snap.sourceMatch
    }, { timeout: 60_000 }).toBe(true)
    await expect.poll(async () => (await edgeSnapshot(page, source)).presentedFrameCallbacks).toBeGreaterThan(0)
    await expect.poll(async () => (await edgeSnapshot(page, source)).inboundFramesDecoded).toBeGreaterThan(0)
    await expect.poll(async () => (await edgeSnapshot(page, source)).videoWidth).toBeGreaterThan(0)
  }
  for (const publisher of plan.publishers) await expect.poll(async () => (await actorSnapshot(pages.get(publisher)!)).outboundFramesEncoded).toBeGreaterThan(0)
  const readEdge = (index: number) => edgeSnapshot(pages.get(plan.edges[index][0])!, plan.edges[index][1])
  const readSender = (index: number) => actorSnapshot(pages.get(plan.publishers[index])!)
  await testInfo.attach('l03-fast-receipt', { contentType: 'application/json', body: await buildL03FastReceipt(plan, readEdge, readSender) })
  if (steadySeconds !== null) {
    const samples = await collectSteadySamples(rowReaderFor(plan, pages), steadySeconds)
    const analysis = analyzeL03(samples, plan.edges, plan.publishers)
    await testInfo.attach('steady-window-measurement', { contentType: 'application/json', body: JSON.stringify(buildL03Measurement('L03', 'steady-window', steadySeconds, samples, analysis, plan.edges, plan.publishers)) })
    if (analysis.outcome === 'failed') throw new Error(`steady measurement failed: ${analysis.failures.join('; ')}`)
  }
}