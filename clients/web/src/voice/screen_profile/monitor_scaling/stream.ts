type Output = MediaStreamTrack & { writable: WritableStream<VideoFrame> }
type APIs = {
  MediaStreamTrackProcessor?: new (init: { track: MediaStreamTrack; maxBufferSize: number }) =>
    { readable: ReadableStream<VideoFrame> }
  MediaStreamTrackGenerator?: new (init: { kind: 'video' }) => Output
}
export interface MonitorPipe { output?: MediaStreamTrack; close(): Promise<void> }

export function monitorPipe(raw: MediaStreamTrack) {
  const { MediaStreamTrackProcessor: Processor, MediaStreamTrackGenerator: Generator } = globalThis as APIs
  if (!Processor || !Generator || typeof OffscreenCanvas === 'undefined' || typeof VideoFrame === 'undefined') return
  let reader: ReadableStreamDefaultReader<VideoFrame>
  try { reader = new Processor({ track: raw, maxBufferSize: 1 }).readable.getReader() }
  catch { return }
  let output: Output | undefined
  let writer: WritableStreamDefaultWriter<VideoFrame> | undefined
  let stopped = false
  return {
    get output() { return output },
    async accept(check: (frame: VideoFrame) => boolean) {
      const timer = setTimeout(() => { void reader.cancel().catch(() => {}) }, 350)
      try {
        for (let i = 0; i < 12; i++) {
          const { value } = await reader.read()
          if (!value) return false
          try {
            if (check(value)) return true
            if (value.format === 'I420') return false
          } finally { value.close() }
        }
        return false
      } finally { clearTimeout(timer) }
    },
    start(check: (frame: VideoFrame) => boolean, ended: () => void) {
      const surface = new OffscreenCanvas(1920, 1080)
      const context = surface.getContext('2d', { alpha: false, willReadFrequently: false })
      if (!context) throw Error('No scaling context')
      output = new Generator({ kind: 'video' })
      output.contentHint = 'motion'
      const sink = writer = output.writable.getWriter()
      const forward = async () => {
        let last = -Infinity
        while (!stopped) {
          const { value: frame } = await reader.read()
          if (!frame) break
          try {
            if (stopped || !check(frame) || context.isContextLost?.()) break
            if (frame.timestamp <= last) continue
            last = frame.timestamp
            context.drawImage(frame, 0, 0, 1920, 1080)
            const scaled = new VideoFrame(surface, { timestamp: last })
            try { await sink.write(scaled) } finally { scaled.close() }
          } finally { frame.close() }
        }
      }
      void forward().then(ended, ended)
      return output
    },
    dispose() {
      stopped = true
      void reader.cancel().catch(() => {})
      void writer?.abort().catch(() => {})
      output?.stop()
    },
  }
}
