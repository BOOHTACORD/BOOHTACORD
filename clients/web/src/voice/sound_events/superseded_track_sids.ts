// Bounded per-actor memory of track SIDs explicitly superseded by an owner-verified replacement. A
// same-media-session replacement retires silently: a late or duplicate TrackUnpublished for that SID is a
// stale callback for an inactive track and must not stop the currently active stream. A replacement under
// a different verified media session retains the retired SID's own session, so its late TrackUnpublished
// still emits exactly one stop for that session, never for the replacement's, and duplicates are ignored.
// Retention is bounded per actor and dies with the voice lifecycle (pause, reseed or actor leave);
// mismatching SIDs that were never explicitly superseded keep their normal behavior, so nothing is
// blanket-ignored.
export class SupersededTrackSids {
  // A record's session is null for a silent retirement; a session-bearing record owes exactly one stop,
  // consumed by the first resolve so a duplicate cannot re-emit it.
  private readonly retired = new Map<string, { sid: string; session: string | null }[]>()
  constructor(private readonly limit = 3) {}
  retire(account: string, trackSid: string, session: string | null = null): void {
    const retained = this.retired.get(account) ?? []
    if (!retained.some(record => record.sid === trackSid)) retained.push({ sid: trackSid, session })
    while (retained.length > this.limit) retained.shift()
    this.retired.set(account, retained)
  }
  resolve(account: string, trackSid: string): { session: string | null } | undefined {
    const record = this.retired.get(account)?.find(candidate => candidate.sid === trackSid)
    if (!record) return undefined
    const { session } = record
    record.session = null
    return { session }
  }
  delete(account: string): void { this.retired.delete(account) }
  clear(): void { this.retired.clear() }
}