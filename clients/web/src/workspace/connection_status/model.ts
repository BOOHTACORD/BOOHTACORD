import type { RealtimeState } from '../../realtime/realtime_store'
import type { VoiceConnectionState } from '../../voice/connection_store'

export function connectionStatus(chat: RealtimeState, voice: VoiceConnectionState,
  rosterAvailable: boolean, lastUpdatedAt: number | null, now: number,
  rosterRetained = lastUpdatedAt !== null, voiceRecovering = false) {
  const age = lastUpdatedAt === null ? '' : ` · ${Math.max(0, Math.floor((now-lastUpdatedAt)/1000))} с. назад`
  return {
    chat: chat === 'CONNECTED' ? 'Чат подключён' : 'Чат обновляется',
    // Issue #965 U18 B packet 9: a genuine initial join announces the pending connection, never
    // the restore; the owner's authoritative recovering view (the signal the dock and prejoin
    // consume) marks the recovery re-admission under JOINING, and the recovery wait keeps the
    // restore line. No room is named on this surface and nothing claims a completed connection.
    voice: voice === 'CONNECTED' || voice === 'LISTENER' ? 'Голос подключён'
      : voice === 'JOINING' && !voiceRecovering ? 'Голос подключается…'
      : voice === 'JOINING' || voice === 'RECONNECTING' ? 'Голос восстанавливается' : 'Голос не подключён',
    roster: (rosterAvailable ? 'Состав обновлён' : rosterRetained ? 'Состав устарел' : 'Состав недоступен')+age,
  }
}
