type RtpIdentity = { id?: unknown; ssrc?: unknown }

let nextRevision = 0

/** Opaque page-local epochs; raw WebRTC identifiers stay in memory only. */
export function createRtpContinuity() {
  let previous = new Map<string, number>()
  return {
    revisions(rows: RtpIdentity[]): Array<number | null> {
      const keys = rows.map(row =>
        typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 256 &&
        typeof row.ssrc === 'number' && Number.isInteger(row.ssrc) && row.ssrc >= 0 && row.ssrc <= 0xffffffff
          ? JSON.stringify([row.id, row.ssrc]) : null,
      )
      const counts = new Map<string, number>()
      for (const key of keys) if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1)
      const current = new Map<string, number>()
      const result = keys.map(key => {
        if (key === null || counts.get(key) !== 1) return null
        const revision = previous.get(key) ?? ++nextRevision
        current.set(key, revision)
        return revision
      })
      previous = current
      return result
    },
  }
}

const trackers = new WeakMap<object, ReturnType<typeof createRtpContinuity>>()

export function continuityForTrack(track: object) {
  let tracker = trackers.get(track)
  if (!tracker) {
    tracker = createRtpContinuity()
    trackers.set(track, tracker)
  }
  return tracker
}
