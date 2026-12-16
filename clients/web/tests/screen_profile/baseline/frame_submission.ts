import { counterRate, presentationMetrics } from './metrics'

export class FrameSubmissionCounter {
  private count: number | null = null
  private revision = 0

  observe(count: unknown) {
    const next = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null
    if (this.count !== null && (next === null || next < this.count)) this.revision++
    this.count = next
  }

  snapshot() {
    return { count: this.count, revision: this.revision, monotonicMs: performance.now() }
  }

  reset() {
    this.count = null
    this.revision++
  }
}

type PresentationSample = {
  monotonicMs: number
  visibilityState: string
  visibilityRevision?: number
  presentationTimestamps: number[]
  frameSubmission?: ReturnType<FrameSubmissionCounter['snapshot']>
}

/** rVFC callbacks and frame submissions describe different browser observations. */
export function summarizePresentation(samples: PresentationSample[]) {
  const callbacks = presentationMetrics(
    samples.slice(1).flatMap(sample => sample.presentationTimestamps),
    samples[0]?.monotonicMs ?? 0, samples.at(-1)?.monotonicMs ?? 0,
  )
  const rates: number[] = []
  for (let index = 1; index < samples.length; index++) {
    const start = samples[index - 1], end = samples[index]
    if (start.visibilityState !== 'visible' || end.visibilityState !== 'visible' ||
        start.visibilityRevision !== end.visibilityRevision) continue
    const left = start.frameSubmission, right = end.frameSubmission
    if (!left || !right || left.revision !== right.revision) continue
    const elapsed = right.monotonicMs - left.monotonicMs
    if (!Number.isFinite(elapsed)) continue
    const rate = counterRate(left.count, right.count, elapsed)
    if (rate !== null) rates.push(rate)
  }
  rates.sort((left, right) => left - right)
  const windows = rates.length
  const lowMiddle = Math.floor((windows - 1) / 2), highMiddle = Math.floor(windows / 2)
  return {
    ...callbacks,
    compositorSubmissionP05Fps: windows ? rates[Math.ceil(windows * 0.05) - 1] : null,
    compositorSubmissionMedianFps: windows ? (rates[lowMiddle] + rates[highMiddle]) / 2 : null,
    compositorSubmissionWindows: windows,
  }
}
