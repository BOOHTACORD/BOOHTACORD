// Bounded per-actor memory of track SIDs explicitly superseded by an owner-verified same-media-session
// replacement. A late or duplicate TrackUnpublished for a superseded SID is a stale callback for an
// inactive track and must not stop the currently active stream. Retention is bounded per actor and dies
// with the voice lifecycle (pause, reseed or actor leave); mismatching SIDs that were never explicitly
// superseded keep their normal behavior, so nothing is blanket-ignored.
export class SupersededTrackSids {
  private readonly retired = new Map<string, string[]>()
  constructor(private readonly limit = 3) {}
  retire(account: string, trackSid: string): void {
    const retained = this.retired.get(account) ?? []
    if (!retained.includes(trackSid)) retained.push(trackSid)
    while (retained.length > this.limit) retained.shift()
    this.retired.set(account, retained)
  }
  isRetired(account: string, trackSid: string): boolean {
    return this.retired.get(account)?.includes(trackSid) ?? false
  }
  delete(account: string): void { this.retired.delete(account) }
  clear(): void { this.retired.clear() }
}