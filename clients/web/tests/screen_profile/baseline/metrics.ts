type CounterLayer = { rid?: string; streamRevision?: number | null; framesEncoded?: number | null; framesDecoded?: number | null }
export type BaselineSample = {
  monotonicMs: number
  visibilityState: string
  visibilityRevision?: number
  outbound: { layers: CounterLayer[] }
  inbound?: { layers: CounterLayer[] }
}

export function counterRate(previous: number | null, current: number | null, elapsedMs: number) {
  if (previous === null || current === null || elapsedMs <= 0) return null
  if (!Number.isFinite(previous) || !Number.isFinite(current) || current < previous) return null
  return (current - previous) / (elapsedMs / 1000)
}

function p05CounterFps(samples: BaselineSample[], direction: 'outbound' | 'inbound') {
  const rates: number[] = []
  for (let index = 1; index < samples.length; index++) {
    const start = samples[index - 1], end = samples[index]
    if (start.visibilityState !== 'visible' || end.visibilityState !== 'visible' || start.visibilityRevision !== end.visibilityRevision) continue
    const priorLayers = direction === 'outbound' ? start.outbound.layers : start.inbound?.layers ?? []
    const currentLayers = direction === 'outbound' ? end.outbound.layers : end.inbound?.layers ?? []
    const previous = uniqueStreams(priorLayers)
    const current = uniqueStreams(currentLayers)
    for (const [revision, layer] of current) {
      const count = direction === 'outbound' ? layer.framesEncoded : layer.framesDecoded
      const prior = previous.get(revision)
      const priorCount = direction === 'outbound' ? prior?.framesEncoded : prior?.framesDecoded
      const rate = counterRate(priorCount ?? null, count ?? null, end.monotonicMs - start.monotonicMs)
      if (rate !== null) rates.push(rate)
    }
  }
  rates.sort((left, right) => left - right)
  return rates.length ? rates[Math.max(0, Math.ceil(rates.length * 0.05) - 1)] : null
}

function uniqueStreams(layers: CounterLayer[]) {
  const streams = new Map<number, CounterLayer>()
  const duplicates = new Set<number>()
  for (const layer of layers) {
    const revision = layer.streamRevision
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 || duplicates.has(revision)) continue
    if (streams.has(revision)) { streams.delete(revision); duplicates.add(revision) }
    else streams.set(revision, layer)
  }
  return streams
}

export function encodedP05Fps(samples: BaselineSample[]) { return p05CounterFps(samples, 'outbound') }
export function decodedP05Fps(samples: BaselineSample[]) { return p05CounterFps(samples, 'inbound') }

export function presentationMetrics(timestamps: number[], startMs: number, endMs: number) {
  const times = timestamps.filter(value => Number.isFinite(value) && value >= startMs && value <= endMs).sort((left, right) => left - right)
  const duration = endMs - startMs
  const gaps: number[] = []
  if (duration > 0) {
    let previous = startMs
    for (const time of times) {
      gaps.push(time - previous)
      previous = time
    }
    gaps.push(endMs - previous)
  }
  const longGaps = gaps.filter(gap => gap > 500)
  const windowRates: number[] = []
  for (let start = startMs; start + 1000 <= endMs; start += 1000) {
    windowRates.push(times.filter(time => time >= start && time < start + 1000).length)
  }
  windowRates.sort((left, right) => left - right)
  return {
    frameCallbacks: times.length,
    presentedFrameCallbackP05Fps: windowRates.length ? windowRates[Math.max(0, Math.ceil(windowRates.length * 0.05) - 1)] : null,
    gapCountOver500Ms: longGaps.length,
    maxGapMs: gaps.length ? Math.max(...gaps) : null,
    excessFreezeRatio: duration > 0 ? longGaps.reduce((sum, gap) => sum + gap - 500, 0) / duration : null,
  }
}

export function frameSequenceMetrics(frameIds: Array<number | null>) {
  let markerFrames = 0, duplicates = 0, skippedFrames = 0
  let previous: number | null = null
  for (const current of frameIds) {
    if (current === null || !Number.isInteger(current)) continue
    markerFrames++
    if (previous !== null) {
      const delta = (current - previous + 4096) % 4096
      if (delta === 0) duplicates++
      else if (delta < 2048) skippedFrames += delta - 1
    }
    previous = current
  }
  return { markerFrames, duplicateFrames: duplicates, skippedFrames }
}
