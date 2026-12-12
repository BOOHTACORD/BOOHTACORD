import { randomUUID } from 'node:crypto'
import type { Browser, TestInfo } from '@playwright/test'
import { analyzeCooldown, waitUntil, watchUntil, type CooldownBatch } from './screen_matrix_l01_phases'
import { collectSteadySamples, readActorSamples } from './screen_matrix_l01_sampling'
import { createL08Actors } from './screen_matrix_l08_actors'
import type { L08Membership, L08Phases } from './screen_matrix_l08_plan'
import { L08TransitionRecorder } from './screen_matrix_l08_transitions'

type L08PilotOptions = { browser: Browser; membership: L08Membership; target: string; testInfo: TestInfo }

export async function runL08Pilot({ browser, membership, target, testInfo }: L08PilotOptions) {
  const { members, phases, switchesPerViewer, roundTrips } = membership
  const room = `screen-matrix-l08-${randomUUID()}`
  const startedAt = performance.now()
  const actors = createL08Actors(browser, target, room, startedAt)
  const elapsed = () => (performance.now() - startedAt) / 1000
  const viewers = members.filter(member => !member.publishes)
  const publishers = members.filter(member => member.publishes)
  const recorder = new L08TransitionRecorder(switchesPerViewer, members.length)
  const spans: Partial<Record<keyof L08Phases, { start: number; end: number }>> = {}
  const failures: string[] = []
  const churn = { departed: 0, peersAfterDeparture: 0, rejoined: 0, peersAfterRejoin: 0 }
  let phase: keyof L08Phases | 'setup' = 'setup'
  let stage = 'setup'
  let encodingPublishers = 0

  async function runPhase(name: keyof L08Phases, run: (deadline: number) => Promise<void>) {
    phase = name
    stage = name
    const start = elapsed()
    const deadline = start + phases[name]
    try {
      await run(deadline)
      await waitUntil(startedAt, deadline)
    } finally {
      spans[name] = { start, end: elapsed() }
      console.log(`L08 ${name} ended at ${spans[name]!.end.toFixed(3)}s`)
    }
  }

  try {
    for (const member of members) await actors.open(member)
    await runPhase('warmup', async deadline => {
      await actors.verifyMembership(members, deadline)
      await Promise.all(publishers.map(actors.publish))
      await Promise.all(members.map(member => actors.selectFresh(member, member.selected, deadline)))
      await Promise.all(publishers.map(member => watchUntil(startedAt, `actor ${member.index} encoding`,
        deadline, async () => (await actors.snapshot(member)).outboundFramesEncoded > 0)))
    })
    await runPhase('ramp', async deadline => {
      stage = 'viewer departure'
      await Promise.all(viewers.map(actors.stop))
      await actors.verifyMembership(publishers, deadline)
      churn.departed = viewers.length
      churn.peersAfterDeparture = publishers.length
      stage = 'viewer rejoin'
      await Promise.all(viewers.map(actors.open))
      await actors.verifyMembership(members, deadline)
      await Promise.all(viewers.map(member => actors.selectFresh(member, member.selected, deadline)))
      churn.rejoined = viewers.length
      churn.peersAfterRejoin = members.length
    })
    await runPhase('steady', async deadline => {
      const senderStart = await Promise.all(publishers.map(actors.snapshot))
      await Promise.all(members.map(async member => {
        let current = member.selected
        let confirmed = 0
        try {
          for (let trip = 0; trip < roundTrips; trip++) {
            for (const next of [member.alternate, member.selected]) {
              await actors.deselect(member, current, deadline)
              const fresh = await actors.selectFresh(member, next, deadline)
              if (elapsed() > deadline) throw new Error('transition finished after the steady deadline')
              recorder.confirmTransition(member.index, elapsed(), fresh.decodedDelta, fresh.presentedDelta)
              confirmed++
              current = next
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          recorder.recordFailure('steady', member.index, confirmed, message)
          failures.push(`actor ${member.index} after ${confirmed} transitions: ${message}`)
        }
      }))
      if (!recorder.allConfirmed()) throw new Error('not every viewer completed the declared transitions')
      console.log(`L08 confirmed ${members.length * switchesPerViewer} source transitions`)
      await waitUntil(startedAt, deadline)
      const senderEnd = await Promise.all(publishers.map(actors.snapshot))
      encodingPublishers = senderEnd.filter((row, i) => row.connected &&
        row.outboundFramesEncoded > senderStart[i].outboundFramesEncoded).length
      if (encodingPublishers !== publishers.length) throw new Error('publisher encoding stalled during steady')
    })
    await runPhase('cooldown', async () => {
      await Promise.all(members.map(actors.stop))
      const readActors = () => readActorSamples(index => actors.snapshot(members[index]), members.length)
      const batches: CooldownBatch[] = (await collectSteadySamples(readActors, phases.cooldown))
        .map(batch => ({ elapsed: batch.elapsed, connected: batch.actors.map(actor => actor.connected),
          reads: batch.actors.map(actor => actor.read) }))
      const cooldown = analyzeCooldown(batches, members.length)
      failures.push(...cooldown.failures)
    })
  } catch (error) {
    failures.push(`${phase} (${stage}): ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    await actors.close()
  }
  const outcome = failures.length ? 'failed' : 'passed'
  await testInfo.attach('l08-switch-measurement', {
    contentType: 'application/json',
    body: JSON.stringify({ ...recorder.summary(), phasesSeconds: phases, measuredSeconds: spans,
      outcome, churn, encodingPublishers, failures,
      limitations: ['local synthetic Chromium and LiveKit', 'capacity, voice, physical devices, and release SLO are unmeasured'] }),
  })
  if (outcome === 'failed') throw new Error(`L08 run failed: ${failures.join('; ')}`)
}
