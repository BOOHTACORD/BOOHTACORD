// Compare Chrome capture cadence before the SDK, encoder and SFU. No pixels leave the track.
export function counter(start) {
  const bins = Array(300).fill(0)
  let last = -Infinity, nonIncreasing = 0, offSize = 0
  return {
    add(frame, now, hidden = false) {
      if (hidden || !Number.isFinite(frame.timestamp)) throw Error('Invalid capture sample')
      const second = Math.floor((now - start) / 1000) - 30
      if (second >= 300) return
      if (frame.timestamp <= last) {
        if (second >= 0) nonIncreasing++
        return
      }
      last = frame.timestamp
      if (second < 0) return
      bins[second]++
      if (frame.displayWidth !== 1920 || frame.displayHeight !== 1080) offSize++
    },
    finish(now) {
      if (now - start < 330000 || !bins.some(Boolean)) throw Error('Incomplete run')
      return { scope: 'capture_only', bins, offSize, nonIncreasing,
        mean: bins.reduce((a, b) => a + b) / 300, p5: [...bins].sort((a, b) => a - b)[14] }
    },
  }
}

export async function constraints(track) {
  if (track.getSettings().displaySurface !== 'monitor') throw Error('Select the entire screen')
  await track.applyConstraints({ width: { max: 1920 }, height: { max: 1080 },
    frameRate: { min: 60, ideal: 90, max: 90 } })
}

export async function capture(signal) {
  if (!globalThis.MediaStreamTrackProcessor) throw Error('Track processor unavailable')
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: true })
  let reader, timeout, elapsed = false
  const stop = () => {
    for (const track of stream.getTracks()) track.stop()
    reader?.cancel().catch(() => {})
  }
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', stop, { once: true })
    const [track] = stream.getVideoTracks()
    track.contentHint = 'motion'
    await constraints(track)
    signal.throwIfAborted()
    reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader()
    const start = performance.now(), meter = counter(start)
    timeout = setTimeout(() => { elapsed = true; stop() }, 330001)
    while (!elapsed) {
      const { value, done } = await reader.read()
      if (done) break
      try { meter.add(value, performance.now(), document.hidden) } finally { value.close() }
    }
    signal.throwIfAborted()
    if (!elapsed) throw Error('Stopped early')
    return meter.finish(performance.now())
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
    stop()
  }
}
