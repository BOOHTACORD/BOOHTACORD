// Per-edge and per-sender measurement rows for the L03 fanout pilot: indexed edge rows (receive
// counters) then indexed sender rows (owner encode counter); no aggregate stands in for a render.
import type { Page } from '@playwright/test'
import type { MatrixSnapshot, MatrixSourceSnapshot } from './screen_matrix_l01_fixture'
import type { Plan } from './screen_matrix_l01_plan'
import type { ActorSample, SampleBatch } from './screen_matrix_l01_sampling'

export type L03EdgeProgress = {
  edge: number; viewer: string; source: string; read: string; connected: boolean; identityLost: boolean; sourceLost: boolean; subscriptionLost: boolean; presentedDelta: number; decodedDelta: number
}
export type L03SenderProgress = { sender: number; identity: string; read: string; connected: boolean; encodedDelta: number }
export type L03Analysis = { outcome: 'passed' | 'failed'; edges: L03EdgeProgress[]; senders: L03SenderProgress[]; failures: string[] }
export type L03SourceInfo = { publisher: string; startSeconds: number; viewerCount: number; encodedAtSeconds: number | null }

export const edgeSnapshot = (page: Page, source: string): Promise<MatrixSourceSnapshot> => page.evaluate(src => window.screenMatrixL01.snapshotSource(src), source)
export const actorSnapshot = (page: Page): Promise<MatrixSnapshot> => page.evaluate(() => window.screenMatrixL01.snapshot())

function emptyRow(actor: number): ActorSample {
  return { actor, read: 'error', connected: false, publicationDiscovered: false, subscriptionActive: false, identityMatch: false, sourceMatch: false, outboundFramesEncoded: 0, presentedFrameCallbacks: 0, inboundFramesDecoded: 0, rtp: { bytesSent: null, bytesReceived: null, packetsLost: null, jitter: null, roundTripTimeMs: null } }
}

export function rowReaderFor(plan: Plan, pages: Map<string, Page>) {
  return () => readL03Rows({
    edge: index => edgeSnapshot(pages.get(plan.edges[index][0])!, plan.edges[index][1]),
    sender: index => actorSnapshot(pages.get(plan.publishers[index])!),
  }, plan.edges, plan.publishers)
}

async function readL03Rows(readers: { edge: (edge: number) => Promise<MatrixSourceSnapshot>; sender: (sender: number) => Promise<MatrixSnapshot> }, edges: [string, string][], publishers: string[]): Promise<ActorSample[]> {
  return Promise.all([
    ...edges.map(async (_edge, index): Promise<ActorSample> => {
      try {
        const snap = await readers.edge(index)
        return { actor: index, read: 'ok', connected: snap.connected, publicationDiscovered: snap.publicationDiscovered, subscriptionActive: snap.subscriptionActive, identityMatch: snap.identityMatch, sourceMatch: snap.sourceMatch, outboundFramesEncoded: 0, presentedFrameCallbacks: snap.presentedFrameCallbacks, inboundFramesDecoded: snap.inboundFramesDecoded, rtp: snap.rtp }
      } catch { return emptyRow(index) }
    }),
    ...publishers.map(async (_sender, index): Promise<ActorSample> => {
      try {
        const snap = await readers.sender(index)
        return { actor: edges.length + index, read: 'ok', connected: snap.connected, publicationDiscovered: snap.publicationDiscovered, subscriptionActive: snap.subscriptionActive, identityMatch: snap.identityMatch, sourceMatch: snap.sourceMatch, outboundFramesEncoded: snap.outboundFramesEncoded, presentedFrameCallbacks: snap.presentedFrameCallbacks, inboundFramesDecoded: snap.inboundFramesDecoded, rtp: snap.rtp }
      } catch { return emptyRow(edges.length + index) }
    }),
  ])
}

export function analyzeL03(batches: SampleBatch[], edges: [string, string][], publishers: string[]): L03Analysis {
  const failures: string[] = []
  const first = batches[0]
  const last = batches[batches.length - 1]
  const edgeProgress = edges.map(([viewer, source], index) => {
    const read = batches.every(batch => batch.actors[index].read === 'ok') ? 'ok' : 'error'
    const connected = batches.every(batch => batch.actors[index].connected)
    const identityLost = batches.some(batch => !batch.actors[index].identityMatch)
    const sourceLost = batches.some(batch => !batch.actors[index].sourceMatch)
    const subscriptionLost = batches.some(batch => !batch.actors[index].subscriptionActive)
    const presentedDelta = last.actors[index].presentedFrameCallbacks - first.actors[index].presentedFrameCallbacks
    const decodedDelta = last.actors[index].inboundFramesDecoded - first.actors[index].inboundFramesDecoded
    if (read !== 'ok') failures.push(`edge ${index} sample read failed`)
    if (!connected) failures.push(`edge ${index} connection lost`)
    if (identityLost) failures.push(`edge ${index} identity lost`)
    if (sourceLost) failures.push(`edge ${index} source lost`)
    if (subscriptionLost) failures.push(`edge ${index} subscription lost`)
    if (presentedDelta <= 0 || decodedDelta <= 0) failures.push(`edge ${index} frame progression stalled`)
    return { edge: index, viewer, source, read, connected, identityLost, sourceLost, subscriptionLost, presentedDelta, decodedDelta }
  })
  const senderProgress = publishers.map((identity, index) => {
    const row = edges.length + index
    const read = batches.every(batch => batch.actors[row].read === 'ok') ? 'ok' : 'error'
    const connected = batches.every(batch => batch.actors[row].connected)
    const encodedDelta = last.actors[row].outboundFramesEncoded - first.actors[row].outboundFramesEncoded
    if (read !== 'ok') failures.push(`sender ${index} sample read failed`)
    if (!connected) failures.push(`sender ${index} connection lost`)
    if (encodedDelta <= 0) failures.push(`sender ${index} encoding stalled`)
    return { sender: index, identity, read, connected, encodedDelta }
  })
  return { outcome: failures.length === 0 ? 'passed' : 'failed', edges: edgeProgress, senders: senderProgress, failures }
}

export function buildL03Measurement(profile: string, mode: string, steadySeconds: number, batches: SampleBatch[], analysis: L03Analysis, edges: [string, string][], publishers: string[]) {
  const labeled = (batch: SampleBatch) => ({
    elapsed: batch.elapsed,
    edges: edges.map(([viewer, source], index) => {
      const row = batch.actors[index]
      return { edge: index, viewer, source, read: row.read, connected: row.connected, subscriptionActive: row.subscriptionActive, identityMatch: row.identityMatch, sourceMatch: row.sourceMatch, presentedFrameCallbacks: row.presentedFrameCallbacks, inboundFramesDecoded: row.inboundFramesDecoded, rtp: row.rtp }
    }),
    senders: publishers.map((identity, index) => {
      const row = batch.actors[edges.length + index]
      return { sender: index, identity, read: row.read, connected: row.connected, outboundFramesEncoded: row.outboundFramesEncoded, rtp: row.rtp }
    }),
  })
  return {
    profile, mode, steadySeconds, sampleIntervalSeconds: 5, directedEdges: edges.length, senders: publishers.length,
    perEdge: analysis.edges, perSender: analysis.senders, batches: batches.map(labeled),
    outcome: analysis.outcome, failures: analysis.failures,
    limitations: [
      'local measurement window only; not a load campaign',
      'warmup, ramp, cooldown, and a complete set of plan repetitions require separate evidence',
      'voice, physical capture/decode, and SLO gates are separate and unproven',
      'no FPS, capacity, or SLO thresholds are implied by these counters',
      'host CPU/RSS and SFU resource sampling belong to the independent orchestrator',
      'each edge and sender row is indexed individually; no sum stands in for a render path',
    ],
  }
}

export async function buildL03FastReceipt(plan: Plan, readEdge: (edge: number) => Promise<MatrixSourceSnapshot>, readSender: (sender: number) => Promise<MatrixSnapshot>) {
  const edges = await Promise.all(plan.edges.map(async ([viewer, source], index) => {
    const snap = await readEdge(index)
    return { edge: index, viewer, source, subscriptionActive: snap.subscriptionActive, identityMatch: snap.identityMatch, sourceMatch: snap.sourceMatch, presentedFrameCallbacks: snap.presentedFrameCallbacks, inboundFramesDecoded: snap.inboundFramesDecoded, videoWidth: snap.videoWidth }
  }))
  const senders = await Promise.all(plan.publishers.map(async (identity, index) => {
    const snap = await readSender(index)
    return { sender: index, identity, connected: snap.connected, outboundFramesEncoded: snap.outboundFramesEncoded }
  }))
  return JSON.stringify({
    profile: 'L03', actors: plan.members.length, publishers: plan.publishers.length, subscriptions: plan.edges.length,
    edges, senders, sendersWithEncodedFrames: senders.filter(sender => sender.outboundFramesEncoded > 0).length,
    outcome: 'PILOT_CORRECTNESS_ONLY', loadPhases: 'NOT_RUN', physical: 'NOT_RUN', cpuQuota: 'NOT_RUN', networkQuota: 'NOT_RUN', sloOutcomes: 'NOT_RUN',
  })
}