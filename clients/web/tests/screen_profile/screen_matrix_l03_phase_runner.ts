// L03 phased orchestration: idle warmup, publisher-staggered ramp where each affected viewer
// attaches only that publisher, a stable 40-edge steady window on the existing 5s cadence, and
// a disconnected cooldown. The calling pilot owns final cleanup; failures accumulate and fail once.
import type { Page, TestInfo } from '@playwright/test'
import type { Plan } from './screen_matrix_l01_plan'
import { analyzeCooldown, analyzeWarmupBatch, rampOffsets, waitUntil, watchUntil, type CooldownBatch, type PhasesWindow } from './screen_matrix_l01_phases'
import { collectSteadySamples } from './screen_matrix_l01_sampling'
import { actorSnapshot, analyzeL03, buildL03Measurement, edgeSnapshot, rowReaderFor, type L03SourceInfo } from './screen_matrix_l03_measurement'

export type L03PhasedOptions = { plan: Plan; phases: PhasesWindow; declaredRepeats: number; pages: Map<string, Page>; testInfo: TestInfo }

export async function runL03PhasedProfile(options: L03PhasedOptions): Promise<void> {
  const { plan, phases, declaredRepeats, pages, testInfo } = options
  const readRows = rowReaderFor(plan, pages)
  const runStartedAt = performance.now()
  const elapsed = () => (performance.now() - runStartedAt) / 1000
  const failures: string[] = []
  const spans: Record<string, { start: number | null; end: number | null }> = {
    warmup: { start: null, end: null }, ramp: { start: null, end: null },
    steady: { start: null, end: null }, cooldown: { start: null, end: null },
  }
  const sources: L03SourceInfo[] = []
  let steadyOutcome: string | null = null
  let cooldownOutcome: string | null = null
  try {
    // Warmup: every actor connected and idle on both sides of the declared window.
    const warmupStart = elapsed()
    spans.warmup.start = warmupStart
    failures.push(...analyzeWarmupBatch('warmup before', await readRows()))
    await waitUntil(runStartedAt, warmupStart + phases.warmup)
    failures.push(...analyzeWarmupBatch('warmup after', await readRows()))
    spans.warmup.end = elapsed()
    console.log(`L03 warmup completed at ${spans.warmup.end.toFixed(3)}s`)

    // Ramp: publish each source at its staggered offset; only its assigned viewers attach.
    const rampStart = elapsed()
    spans.ramp.start = rampStart
    const rampEndsAt = rampStart + phases.ramp
    const offsets = rampOffsets(plan.publishers.length, phases.ramp)
    for (let index = 0; index < plan.publishers.length; index++) {
      const identity = plan.publishers[index]
      const viewers = plan.edges.filter(edge => edge[1] === identity).map(([viewer]) => viewer)
      await waitUntil(runStartedAt, rampStart + offsets[index])
      const source: L03SourceInfo = { publisher: identity, startSeconds: elapsed(), viewerCount: viewers.length, encodedAtSeconds: null }
      sources.push(source)
      await pages.get(identity)!.evaluate(() => window.screenMatrixL01.publish())
      for (const viewer of viewers) {
        const page = pages.get(viewer)!
        await watchUntil(runStartedAt, `${viewer} discovery of ${identity}`, rampEndsAt, async () => (await edgeSnapshot(page, identity)).publicationDiscovered)
        await page.evaluate(src => window.screenMatrixL01.selectSource(src), identity)
        await watchUntil(runStartedAt, `${viewer} subscription to ${identity}`, rampEndsAt, async () => {
          const snap = await edgeSnapshot(page, identity)
          return snap.subscriptionActive && snap.identityMatch && snap.sourceMatch
        })
        await watchUntil(runStartedAt, `${viewer} presenting ${identity}`, rampEndsAt, async () => {
          const snap = await edgeSnapshot(page, identity)
          return snap.presentedFrameCallbacks > 0 && snap.inboundFramesDecoded > 0 && snap.videoWidth > 0
        })
      }
      source.encodedAtSeconds = await watchUntil(runStartedAt, `${identity} encoded frames`, rampEndsAt,
        async () => (await actorSnapshot(pages.get(identity)!)).outboundFramesEncoded > 0)
    }
    await waitUntil(runStartedAt, rampEndsAt)
    spans.ramp.end = elapsed()
    console.log(`L03 ramp completed at ${spans.ramp.end.toFixed(3)}s`)

    // Steady: the existing five-second cadence with per-edge and per-sender indexed rows.
    spans.steady.start = elapsed()
    const samples = await collectSteadySamples(readRows, phases.steady)
    const analysis = analyzeL03(samples, plan.edges, plan.publishers)
    spans.steady.end = elapsed()
    console.log(`L03 steady completed at ${spans.steady.end.toFixed(3)}s`)
    steadyOutcome = analysis.outcome
    await testInfo.attach('steady-window-measurement', { contentType: 'application/json', body: JSON.stringify(buildL03Measurement('L03', 'profile-phases-steady', phases.steady, samples, analysis, plan.edges, plan.publishers)) })
    if (analysis.outcome === 'failed') failures.push(...analysis.failures.map(failure => `steady: ${failure}`))

    // Cooldown: stop all actor media and connections, then sample disconnection for the window.
    spans.cooldown.start = elapsed()
    const stops = await Promise.allSettled(plan.members.map(member => pages.get(member)!.evaluate(() => window.screenMatrixL01.stop())))
    stops.forEach((result, index) => { if (result.status === 'rejected') failures.push(`actor ${index} failed to stop at cooldown start`) })
    const cooldownBatches: CooldownBatch[] = (await collectSteadySamples(readRows, phases.cooldown))
      .map(batch => ({ elapsed: batch.elapsed, connected: batch.actors.map(actor => actor.connected), reads: batch.actors.map(actor => actor.read) }))
    const cooldown = analyzeCooldown(cooldownBatches, plan.edges.length + plan.publishers.length)
    spans.cooldown.end = elapsed()
    console.log(`L03 cooldown completed at ${spans.cooldown.end.toFixed(3)}s`)
    cooldownOutcome = cooldown.outcome
    if (cooldown.outcome === 'failed') failures.push(...cooldown.failures.map(failure => `cooldown: ${failure}`))
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error))
  }
  const outcome = failures.length === 0 ? 'passed' : 'failed'
  await testInfo.attach('phased-profile-measurement', {
    contentType: 'application/json',
    body: JSON.stringify({
      profile: 'L03', mode: 'profile-phases', repetition: 1, declaredRepeats, singleRepetitionOnly: true,
      traffic: 'one local synthetic-canvas repetition on a disposable loopback SFU; no real device capture, voice, or SLO traffic',
      plannedSeconds: phases, measuredSeconds: spans, outcome, failures, sources, steadyOutcome, cooldownOutcome,
      counts: { actors: plan.members.length, publishers: plan.publishers.length, subscriptions: plan.edges.length, sourcesWithEncodedFrames: sources.filter(source => source.encodedAtSeconds !== null).length },
      limitations: [
        `single repetition of the ${declaredRepeats}-repetition L03 plan; repeats beyond one are not exercised`,
        'local synthetic canvas traffic only; no real device capture, decode, presentation, voice, capacity, or SLO evidence',
        'no FPS or SLO thresholds are implied by these counters; host CPU/RSS and SFU resource sampling belong to the orchestrator',
      ],
    }),
  })
  if (outcome === 'failed') throw new Error(`phased L03 run failed: ${failures.join('; ')}`)
}