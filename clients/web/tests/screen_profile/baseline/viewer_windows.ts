import { summarizePresentation } from './frame_submission'
import { decodedP05Fps, type BaselineSample } from './metrics'

type ViewerSample = BaselineSample & Parameters<typeof summarizePresentation>[0][number] & {
  inbound: { candidateProtocol: string | null }
}

// Bucket complete stats intervals by their start time on the viewer clock only.
// Adjacent buckets share a boundary observation, never a counted interval.
export function viewerWindows(samples: ViewerSample[], durationMs: number) {
  const origin = samples[0]?.monotonicMs
  if (!Number.isFinite(origin)) return []
  const result = []
  let index = 0
  for (let offset = 0; offset < durationMs; offset += 60000) {
    const start = index
    const limit = origin + Math.min(durationMs, offset + 60000)
    while (index + 1 < samples.length && samples[index].monotonicMs < limit) index++
    const part = samples.slice(start, index + 1)
    const intervals = part.length - 1
    const presentation = summarizePresentation(part)
    const protocols = new Set<string>()
    let visibleIntervals = 0
    for (const [i, sample] of part.entries()) {
      const protocol = sample.inbound.candidateProtocol
      if (intervals && (protocol === 'udp' || protocol === 'tcp')) protocols.add(protocol)
      if (i && sample.visibilityState === 'visible' && part[i - 1].visibilityState === 'visible' &&
          sample.visibilityRevision === part[i - 1].visibilityRevision) visibleIntervals++
    }
    result.push({
      offsetMs: offset, intervals, visibleIntervals, protocols: [...protocols],
      sampledMs: samples[index].monotonicMs - samples[start].monotonicMs,
      decodedP05Fps: decodedP05Fps(part),
      compositorP05Fps: presentation.compositorSubmissionP05Fps,
      compositorIntervals: presentation.compositorSubmissionWindows,
    })
  }
  return result
}
