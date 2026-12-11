// Pure helpers shared by the browser fixture and the Node-side probe for profiles L01 and L02;
// unknown RTP values stay null and only curated numerics/booleans leave the fixture.
import type { MatrixSnapshot } from './screen_matrix_l01_fixture'
import type { ProfileId } from './screen_matrix_l01_plan'
import type { sanitizeTrackStats } from './baseline/stats'

export type RtpFields = { bytesSent: number | null; bytesReceived: number | null; packetsLost: number | null; jitter: number | null; roundTripTimeMs: number | null }

export type ActorSample = {
  actor: number; read: 'ok' | 'error'; connected: boolean; publicationDiscovered: boolean
  subscriptionActive: boolean; identityMatch: boolean; sourceMatch: boolean
  outboundFramesEncoded: number; presentedFrameCallbacks: number; inboundFramesDecoded: number; rtp: RtpFields
}

export type SampleBatch = { elapsed: number; actors: ActorSample[] }
export type SteadyActor = { actor: number; read: string; connectionLost: boolean; identityLost: boolean; sourceLost: boolean; presentedDelta: number; decodedDelta: number; encodedDelta: number }
export type SteadyAnalysis = { outcome: 'passed' | 'failed'; actors: SteadyActor[]; failures: string[] }

const STEADY_INTERVAL_SECONDS = 5
const EMPTY_RTP: RtpFields = { bytesSent: null, bytesReceived: null, packetsLost: null, jitter: null, roundTripTimeMs: null }

type ScopedStats = ReturnType<typeof sanitizeTrackStats>

// The fixture publishes a single video layer. ICE transport data stays local to the stats adapter.
export function rtpFromScopedStats(inbound: ScopedStats, outbound: ScopedStats): RtpFields {
  const receive = inbound.layers[0]
  const send = outbound.layers[0]
  const rtt = inbound.currentRoundTripTime ?? outbound.currentRoundTripTime
  return { bytesSent: send?.bytes ?? null, bytesReceived: receive?.bytes ?? null,
    packetsLost: receive?.packetsLost ?? null, jitter: receive?.jitter ?? null,
    roundTripTimeMs: rtt === null ? null : rtt * 1000 }
}

export function parseSteadySeconds(raw: string | undefined): number | null {
  if (raw === undefined) return null
  if (!/^\d+$/.test(raw)) throw new Error('SCREEN_MATRIX_STEADY_SECONDS must be an integer between 10 and 600')
  const seconds = Number(raw)
  if (seconds < 10 || seconds > 600) throw new Error('SCREEN_MATRIX_STEADY_SECONDS must be an integer between 10 and 600')
  return seconds
}

export function requireLoopbackTarget(value: string) {
  let target: URL
  try { target = new URL(value) } catch { throw new Error('SCREEN_SHARE_SFU_URL must be an explicit ws://127.0.0.1:<port> URL') }
  if (target.protocol !== 'ws:' || target.hostname !== '127.0.0.1' || !target.port) throw new Error('only an explicit-port ws://127.0.0.1 target is accepted')
  return value
}

function emptyActorSample(actor: number): ActorSample {
  return { actor, read: 'error', connected: false, publicationDiscovered: false, subscriptionActive: false, identityMatch: false, sourceMatch: false, outboundFramesEncoded: 0, presentedFrameCallbacks: 0, inboundFramesDecoded: 0, rtp: EMPTY_RTP }
}

export async function readActorSamples(fetchSnapshot: (index: number) => Promise<MatrixSnapshot>, actorCount: number): Promise<ActorSample[]> {
  return Promise.all(Array.from({ length: actorCount }, (_, index) => fetchSnapshot(index).then(
    snap => ({
      actor: index, read: 'ok' as const, connected: snap.connected, publicationDiscovered: snap.publicationDiscovered,
      subscriptionActive: snap.subscriptionActive, identityMatch: snap.identityMatch, sourceMatch: snap.sourceMatch,
      outboundFramesEncoded: snap.outboundFramesEncoded, presentedFrameCallbacks: snap.presentedFrameCallbacks,
      inboundFramesDecoded: snap.inboundFramesDecoded, rtp: snap.rtp,
    }),
    () => emptyActorSample(index))))
}

// Collect monotonic batches about every five seconds and await each before scheduling the next.
export async function collectSteadySamples(readActors: () => Promise<ActorSample[]>, steadySeconds: number): Promise<SampleBatch[]> {
  const startedAt = performance.now()
  const deadlineMs = steadySeconds * 1000
  const batches: SampleBatch[] = []
  const capture = async () => {
    batches.push({ elapsed: Math.round(performance.now() - startedAt) / 1000, actors: await readActors() })
  }
  await capture()
  let dueMs = STEADY_INTERVAL_SECONDS * 1000
  while (performance.now() - startedAt < deadlineMs) {
    const remaining = Math.min(dueMs, deadlineMs) - (performance.now() - startedAt)
    if (remaining > 0) await new Promise<void>(resolve => setTimeout(resolve, remaining))
    await capture()
    dueMs += STEADY_INTERVAL_SECONDS * 1000
  }
  return batches
}

export function analyzeSteady(samples: SampleBatch[], actorCount: number, senderIndices: number[]): SteadyAnalysis {
  const actors: SteadyActor[] = []
  const failures: string[] = []
  for (let index = 0; index < actorCount; index++) {
    const first = samples[0].actors[index]
    const last = samples[samples.length - 1].actors[index]
    const read = samples.every(batch => batch.actors[index].read === 'ok') ? 'ok' : 'error'
    const connectionLost = samples.some(batch => !batch.actors[index].connected)
    const identityLost = samples.some(batch => !batch.actors[index].identityMatch || !batch.actors[index].subscriptionActive)
    const sourceLost = samples.some(batch => !batch.actors[index].sourceMatch)
    const presentedDelta = last.presentedFrameCallbacks - first.presentedFrameCallbacks
    const decodedDelta = last.inboundFramesDecoded - first.inboundFramesDecoded
    const encodedDelta = last.outboundFramesEncoded - first.outboundFramesEncoded
    actors.push({ actor: index, read, connectionLost, identityLost, sourceLost, presentedDelta, decodedDelta, encodedDelta })
    if (read !== 'ok') failures.push(`actor ${index} sample read failed`)
    if (connectionLost) failures.push(`actor ${index} connection lost`)
    if (identityLost) failures.push(`actor ${index} identity lost`)
    if (sourceLost) failures.push(`actor ${index} source lost`)
    if (presentedDelta <= 0 || decodedDelta <= 0) failures.push(`actor ${index} frame progression stalled`)
    if (senderIndices.includes(index) && encodedDelta <= 0) failures.push(`sender ${index} encoding stalled`)
  }
  return { outcome: failures.length === 0 ? 'passed' : 'failed', actors, failures }
}

export function buildSteadyAttachment(profile: ProfileId, steadySeconds: number, samples: SampleBatch[], analysis: SteadyAnalysis) {
  return {
    profile, mode: 'steady-window', steadySeconds, sampleIntervalSeconds: STEADY_INTERVAL_SECONDS,
    actorCount: analysis.actors.length, samples, perActor: analysis.actors, outcome: analysis.outcome, failures: analysis.failures,
    limitations: [
      'local steady window only; not a load campaign',
      'warmup, ramp, cooldown, and a complete set of plan repetitions require separate evidence',
      'voice, physical capture/decode, and SLO gates are separate and unproven',
      'no FPS, capacity, or SLO thresholds are implied by these counters',
      'host CPU/RSS and SFU resource sampling belong to the independent orchestrator',
    ],
  }
}
