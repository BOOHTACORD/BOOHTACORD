import type { VoiceConnectionState } from './connection_store'

interface VoiceStatus {
  state: VoiceConnectionState
  recovering: boolean
  microphoneMuted: boolean
  microphonePermissionDenied: boolean
  deafened: boolean
}

export function nearbyStatus(voice: VoiceStatus): string {
  if (voice.recovering || voice.state === 'RECONNECTING') return 'Восстанавливаем связь'
  if (voice.state === 'JOINING') return 'Подключаемся'
  if (voice.state === 'LEAVING') return 'Выходим'
  if (voice.state === 'ERROR') return 'Ошибка подключения'
  if (voice.state === 'IDLE') return 'Голос отключён'
  if (voice.deafened) return 'Звук выключен'
  if (voice.microphonePermissionDenied) return 'Микрофон недоступен'
  if (voice.state === 'LISTENER') return 'Слушатель'
  return voice.microphoneMuted ? 'Микрофон выключен' : 'Голос подключён'
}
