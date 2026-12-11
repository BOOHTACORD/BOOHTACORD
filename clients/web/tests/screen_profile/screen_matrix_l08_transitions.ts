// Per-viewer transition recording for the L08 switch phase: confirmed A->B and B->A transitions,
// fresh decoded/presented deltas, switch timestamps and failures, all keyed by actor index only.
// No credentials, network IDs, URLs, or identity lists are stored or attached.
export type L08Transition = { transition: number; atSeconds: number; decodedDelta: number; presentedDelta: number }
export type L08Failure = { phase: string; actorIndex: number; counter: number; message: string }
export type L08ViewerRecord = {
  actorIndex: number; transitionsConfirmed: number; roundTrips: number
  decodedDeltaTotal: number; presentedDeltaTotal: number
  firstSwitchAtSeconds: number | null; lastSwitchAtSeconds: number | null
  transitions: L08Transition[]; failures: L08Failure[]
}

export class L08TransitionRecorder {
  private readonly records: L08ViewerRecord[] = []
  constructor(private readonly switchesPerViewer: number, actorCount: number) {
    for (let index = 0; index < actorCount; index++) {
      this.records.push({
        actorIndex: index, transitionsConfirmed: 0, roundTrips: 0, decodedDeltaTotal: 0, presentedDeltaTotal: 0,
        firstSwitchAtSeconds: null, lastSwitchAtSeconds: null, transitions: [], failures: [],
      })
    }
  }
  private record(actorIndex: number): L08ViewerRecord {
    const record = this.records[actorIndex]
    if (!record) throw new Error(`unknown L08 actor index ${actorIndex}`)
    return record
  }
  // Each confirmed leg is one transition; every second confirmed leg completes one A->B->A round trip.
  confirmTransition(actorIndex: number, atSeconds: number, decodedDelta: number, presentedDelta: number) {
    const record = this.record(actorIndex)
    if (decodedDelta <= 0 || presentedDelta <= 0 || record.transitionsConfirmed >= this.switchesPerViewer) {
      throw new Error(`invalid transition evidence for actor ${actorIndex}`)
    }
    record.transitionsConfirmed++
    record.transitions.push({ transition: record.transitionsConfirmed, atSeconds, decodedDelta, presentedDelta })
    record.decodedDeltaTotal += decodedDelta
    record.presentedDeltaTotal += presentedDelta
    record.firstSwitchAtSeconds ??= atSeconds
    record.lastSwitchAtSeconds = atSeconds
    if (record.transitionsConfirmed % 2 === 0) record.roundTrips++
  }
  recordFailure(phase: string, actorIndex: number, counter: number, message: string) {
    this.record(actorIndex).failures.push({ phase, actorIndex, counter, message })
  }
  allConfirmed(): boolean {
    return this.records.every(record => record.transitionsConfirmed === this.switchesPerViewer)
  }
  summary() {
    return {
      profile: 'L08', mode: 'l08-join-leave-switch', scenario: 'join-leave-switch-a-b-a',
      switchesPerViewer: this.switchesPerViewer,
      confirmedTransitionsPerViewer: this.records.map(record => record.transitionsConfirmed),
      roundTripsPerViewer: this.records.map(record => record.roundTrips),
      viewers: this.records,
    }
  }
}
