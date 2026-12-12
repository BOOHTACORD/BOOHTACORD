// Browser-phase orchestration for the compiled profile (L01, L02, L04 or L05); the calling spec owns final cleanup.
import type { Page, TestInfo } from '@playwright/test'
import type { MatrixSnapshot } from './screen_matrix_l01_fixture'
import type { Plan, ProfileId } from './screen_matrix_l01_plan'
import { analyzeSteady, buildSteadyAttachment, collectSteadySamples, readActorSamples } from './screen_matrix_l01_sampling'
import { analyzeCooldown, analyzeWarmupBatch, rampOffsets, waitUntil, watchUntil, type CooldownBatch, type PhasesWindow } from './screen_matrix_l01_phases'

export type PhasedRunOptions = {
  plan: Plan; profile: ProfileId; phases: PhasesWindow; declaredRepeats: number
  pages: Map<string, Page>; snapshot: (identity: string) => Promise<MatrixSnapshot>; testInfo: TestInfo
}

export async function runPhasedProfile(options: PhasedRunOptions): Promise<void> {
  const { plan, profile, phases, declaredRepeats, pages, snapshot, testInfo } = options
  const members = plan.members
  const runStartedAt = performance.now()
  const elapsed = () => (performance.now() - runStartedAt) / 1000
  const failures: string[] = []
  const readActors = () => readActorSamples(index => snapshot(members[index]), members.length)
  const spans: Record<string, { start: number | null; end: number | null }> = {
    warmup: { start: null, end: null }, ramp: { start: null, end: null },
    steady: { start: null, end: null }, cooldown: { start: null, end: null },
  }
  const begin = (phase: string) => {
    const start = elapsed()
    spans[phase] = { start, end: null }
    return start
  }
  const finish = (phase: keyof PhasesWindow) => {
    const end = elapsed()
    spans[phase].end = end
    console.log(`${profile} ${phase} completed at ${end.toFixed(3)}s`)
  }
  const sources: { publisher: string; startSeconds: number; viewerCount: number; encodedAtSeconds: number | null }[] = []
  let steadyOutcome: string | null = null
  let cooldownOutcome: string | null = null
  try {
    // Warmup: every actor connected and idle on both sides of the declared window.
    const warmupStart = begin('warmup')
    failures.push(...analyzeWarmupBatch('warmup before', await readActors()))
    await waitUntil(runStartedAt, warmupStart + phases.warmup)
    finish('warmup')
    failures.push(...analyzeWarmupBatch('warmup after', await readActors()))

    // Ramp: publish each source at its staggered offset (the declared ramp evenly spaced across
    // the publishers), select its assigned viewers, and verify encoding and frame presentation.
    const rampStart = begin('ramp')
    const rampEndsAt = rampStart + phases.ramp
    const offsets = rampOffsets(plan.publishers.length, phases.ramp)
    for (let index = 0; index < plan.publishers.length; index++) {
      const identity = plan.publishers[index]
      const viewers = plan.edges.filter(edge => edge[1] === identity).map(([viewer]) => viewer)
      await waitUntil(runStartedAt, rampStart + offsets[index])
      const source = { publisher: identity, startSeconds: elapsed(), viewerCount: viewers.length, encodedAtSeconds: null as number | null }
      sources.push(source)
      await pages.get(identity)!.evaluate(() => window.screenMatrixL01.publish())
      for (const viewer of viewers) {
        await watchUntil(runStartedAt, `${viewer} discovery of ${identity}`, rampEndsAt,
          async () => (await snapshot(viewer)).publicationDiscovered)
        await pages.get(viewer)!.evaluate(() => window.screenMatrixL01.select())
        await watchUntil(runStartedAt, `${viewer} subscription to ${identity}`, rampEndsAt, async () => {
          const snap = await snapshot(viewer)
          return snap.subscriptionActive && snap.identityMatch && snap.sourceMatch
        })
        await watchUntil(runStartedAt, `${viewer} presenting ${identity}`, rampEndsAt, async () => {
          const snap = await snapshot(viewer)
          return snap.presentedFrameCallbacks > 0 && snap.inboundFramesDecoded > 0 && snap.videoWidth > 0
        })
      }
      source.encodedAtSeconds = await watchUntil(runStartedAt, `${identity} encoded frames`, rampEndsAt,
        async () => (await snapshot(identity)).outboundFramesEncoded > 0)
    }
    await waitUntil(runStartedAt, rampEndsAt)
    finish('ramp')

    // Steady: the existing five-second sampler and its exact correctness analysis.
    begin('steady')
    const senderIndices = plan.publishers.map(publisher => members.indexOf(publisher))
    const samples = await collectSteadySamples(readActors, phases.steady)
    const analysis = analyzeSteady(samples, members.length, senderIndices)
    finish('steady')
    steadyOutcome = analysis.outcome
    const steady = buildSteadyAttachment(profile, phases.steady, samples, analysis)
    await testInfo.attach('steady-window-measurement', { contentType: 'application/json', body: JSON.stringify({
      ...steady, mode: 'profile-phases-steady', limitations: steady.limitations.slice(2),
    }) })
    if (analysis.outcome === 'failed') failures.push(...analysis.failures.map(failure => `steady: ${failure}`))

    // Cooldown: stop actor media and connections, then sample disconnection for the full window.
    begin('cooldown')
    const stops = await Promise.allSettled(members.map(member => pages.get(member)!.evaluate(() => window.screenMatrixL01.stop())))
    stops.forEach((result, index) => { if (result.status === 'rejected') failures.push(`actor ${index} failed to stop at cooldown start`) })
    const cooldownBatches: CooldownBatch[] = (await collectSteadySamples(readActors, phases.cooldown))
      .map(batch => ({ elapsed: batch.elapsed, connected: batch.actors.map(actor => actor.connected), reads: batch.actors.map(actor => actor.read) }))
    const cooldown = analyzeCooldown(cooldownBatches, members.length)
    finish('cooldown')
    cooldownOutcome = cooldown.outcome
    if (cooldown.outcome === 'failed') failures.push(...cooldown.failures.map(failure => `cooldown: ${failure}`))
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error))
  }
  const outcome = failures.length === 0 ? 'passed' : 'failed'
  await testInfo.attach('phased-profile-measurement', {
    contentType: 'application/json',
    body: JSON.stringify({
      profile, mode: 'profile-phases', repetition: 1, declaredRepeats, singleRepetitionOnly: true,
      traffic: 'one local synthetic-canvas repetition on a disposable loopback SFU; no real device capture, voice, or SLO traffic',
      plannedSeconds: phases, measuredSeconds: spans, outcome, failures, sources, steadyOutcome, cooldownOutcome,
      counts: { actors: members.length, publishers: plan.publishers.length, subscriptions: plan.edges.length, sourcesWithEncodedFrames: sources.filter(source => source.encodedAtSeconds !== null).length },
      limitations: [
        `single repetition of the ${declaredRepeats}-repetition ${profile} plan; repeats beyond one are not exercised`,
        'local synthetic canvas traffic only; no real device capture, decode, presentation, voice, capacity, or SLO evidence',
        'no FPS or SLO thresholds are implied by these counters; host CPU/RSS and SFU resource sampling belong to the orchestrator',
      ],
    }),
  })
  if (outcome === 'failed') throw new Error(`phased ${profile} run failed: ${failures.join('; ')}`)
}
