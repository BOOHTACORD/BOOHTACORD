// Pure phase-window helpers for the opt-in L01 phased pilot; no Node-only imports here. Phase
// durations and the repeat declaration come from the compiled plan, never from operator overrides.
import type { Plan } from './screen_matrix_l01_plan'

export type PhasesWindow = { warmup: number; ramp: number; steady: number; cooldown: number }

export type WarmupSample = {
  actor: number; read: string; connected: boolean; publicationDiscovered: boolean
  subscriptionActive: boolean; outboundFramesEncoded: number
  presentedFrameCallbacks: number; inboundFramesDecoded: number
}

export type CooldownBatch = { elapsed: number; connected: boolean[]; reads: string[] }
export type CooldownActor = { actor: number; read: string; disconnectedSamples: number; stillConnectedAtSeconds: number | null }
export type CooldownAnalysis = { outcome: 'passed' | 'failed'; actors: CooldownActor[]; failures: string[] }

export function parsePhasesMode(raw: string | undefined): boolean {
  if (raw === undefined) return false
  if (raw !== '1') throw new Error('SCREEN_MATRIX_PHASES must be 1; only the probe runner sets it for --profile-phases')
  return true
}

function positiveNumber(source: Record<string, unknown>, key: string, label: string) {
  const value = source[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error(`plan ${label} must be a positive finite number`)
  return value
}

export function requirePhasesWindow(plan: Plan): PhasesWindow {
  return {
    warmup: positiveNumber(plan.phasesSeconds, 'warmup', 'phases_seconds.warmup'),
    ramp: positiveNumber(plan.phasesSeconds, 'ramp', 'phases_seconds.ramp'),
    steady: positiveNumber(plan.phasesSeconds, 'steady', 'phases_seconds.steady'),
    cooldown: positiveNumber(plan.phasesSeconds, 'cooldown', 'phases_seconds.cooldown'),
  }
}

export function requireDeclaredRepeats(plan: Plan): number {
  const repeats = plan.repeats
  if (typeof repeats !== 'number' || !Number.isInteger(repeats) || repeats < 1) throw new Error('plan repeats must be a positive integer')
  return repeats
}

// The four L01 sources enter the ramp evenly spaced (0/15/30/45s at the declared 60s ramp); the
// spacing derives from the plan ramp, so a different ramp re-spaces instead of re-timing.
export function rampOffsets(publisherCount: number, rampSeconds: number): number[] {
  return Array.from({ length: publisherCount }, (_, index) => (index * rampSeconds) / publisherCount)
}

// Warmup proves every actor connected and idle: no discovery, subscription, or frame counters
// on either side of the window. Any deviation is a phase-check failure for the caller to raise.
export function analyzeWarmupBatch(label: string, samples: WarmupSample[]): string[] {
  const failures: string[] = []
  for (const sample of samples) {
    if (sample.read !== 'ok') failures.push(`${label}: actor ${sample.actor} sample read failed`)
    if (!sample.connected) failures.push(`${label}: actor ${sample.actor} not connected`)
    if (sample.publicationDiscovered) failures.push(`${label}: actor ${sample.actor} discovered a publication`)
    if (sample.subscriptionActive) failures.push(`${label}: actor ${sample.actor} subscribed`)
    if (sample.outboundFramesEncoded > 0) failures.push(`${label}: actor ${sample.actor} encoded frames`)
    if (sample.presentedFrameCallbacks > 0 || sample.inboundFramesDecoded > 0) failures.push(`${label}: actor ${sample.actor} presented or decoded frames`)
  }
  return failures
}

// Cooldown proves every actor stayed disconnected after its stop; any reconnection is a failure.
export function analyzeCooldown(batches: CooldownBatch[], actorCount: number): CooldownAnalysis {
  const actors: CooldownActor[] = []
  const failures: string[] = []
  for (let index = 0; index < actorCount; index++) {
    const read = batches.every(batch => batch.reads[index] === 'ok') ? 'ok' : 'error'
    const stillConnected = batches.find(batch => batch.connected[index]) ?? null
    const disconnectedSamples = batches.filter(batch => !batch.connected[index]).length
    actors.push({ actor: index, read, disconnectedSamples, stillConnectedAtSeconds: stillConnected?.elapsed ?? null })
    if (read !== 'ok') failures.push(`actor ${index} cooldown sample read failed`)
    if (stillConnected) failures.push(`actor ${index} still connected ${stillConnected.elapsed}s into cooldown`)
  }
  return { outcome: failures.length === 0 ? 'passed' : 'failed', actors, failures }
}

// Monotonic wall-time helpers for the phased runner: sleep until an absolute deadline measured
// from the run start, or poll met() until that deadline, returning observed elapsed seconds once
// met or failing the phase check once the deadline passes without the condition holding.
export async function waitUntil(runStartedAt: number, deadlineSeconds: number): Promise<void> {
  const deadlineMs = runStartedAt + deadlineSeconds * 1000
  while (performance.now() < deadlineMs) {
    await new Promise<void>(resolve => setTimeout(resolve, Math.ceil(deadlineMs - performance.now())))
  }
}

export async function watchUntil(runStartedAt: number, label: string, deadlineSeconds: number, met: () => Promise<boolean>): Promise<number> {
  const elapsed = () => (performance.now() - runStartedAt) / 1000
  while (elapsed() < deadlineSeconds) {
    const matched = await met()
    const observation = elapsed()
    if (observation > deadlineSeconds) break
    if (matched) return observation
    await waitUntil(runStartedAt, Math.min(deadlineSeconds, observation + 0.25))
  }
  throw new Error(`phase check failed: ${label} not met by ${deadlineSeconds}s`)
}