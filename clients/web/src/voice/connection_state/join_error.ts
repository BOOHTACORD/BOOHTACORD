import { VoiceRequestError } from '../admission_client'

const fallbackMessage = 'Не удалось подключиться к голосовому каналу.'
// The deadline and cancellation lines are the owner's own facts: a wait that ran out is not a
// definite failure and a cancelled attempt is not a rejection, so neither borrows another line.
// The literals live in connection_deadline.ts and room_admission/intent.ts; a drifted literal
// degrades to the safe fallback rather than to a wrong claim.
const deadlineMessage = 'Превышено время ожидания голосового подключения.'
const cancelledMessage = 'Голосовое подключение отменено.'
// Shared vocabulary with request_feedback.ts for the same HTTP facts.
const sessionMessage = 'Сессия завершена. Войдите снова.'
const serviceMessage = 'Сервис временно не отвечает. Попробуйте позже.'
const securityMessage = 'Сервер отклонил подключение по настройкам безопасности. Откройте приложение по его основному адресу или обратитесь к администратору.'
// An unmapped rejection states the reached fact only — the raw code stays out of the surface.
const rejectionMessage = 'Сервер отклонил запрос подключения к голосу.'

export interface VoiceJoinOutcome {
  kind: 'denied' | 'timeout'
  channelId: string
}

export function voiceJoinOutcome(cause: unknown, channelId: string): VoiceJoinOutcome | null {
  if (cause instanceof VoiceRequestError && cause.status === 403) return { kind: 'denied', channelId }
  if (cause instanceof Error && cause.message === deadlineMessage) return { kind: 'timeout', channelId }
  return null
}

export function voiceJoinErrorMessage(cause: unknown): string {
  if (!(cause instanceof Error)) return fallbackMessage
  if (cause instanceof VoiceRequestError) return voiceAdmissionMessage(cause)

  if (cause.name === 'NotAllowedError') {
    return 'Браузер запретил доступ к микрофону. Разрешите его в настройках сайта и повторите попытку или подключитесь без микрофона.'
  }
  if (cause.name === 'NotFoundError') {
    return 'Микрофон не найден. Подключитесь без микрофона или подключите устройство и повторите попытку.'
  }
  if (cause.name === 'OverconstrainedError') {
    return 'Выбранный микрофон не поддерживает необходимые настройки. Выберите другое устройство или подключитесь без микрофона.'
  }
  if (cause.message === deadlineMessage) return deadlineMessage + ' Проверьте состояние подключения перед повторным входом.'
  if (cause.message === cancelledMessage) return cancelledMessage

  return fallbackMessage
}

function voiceAdmissionMessage(cause: VoiceRequestError): string {
  switch (cause.code) {
    case 'VOICE_ROOM_FULL': return 'В голосовом канале уже 20 участников.'
    case 'ACTIVE_VOICE_LEASE':
      // The server's own conflict fact; the transfer stays the existing connection's decision,
      // so the line promises neither a retry nor a handoff.
      return 'Голос уже подключён в другом окне или на другом устройстве.'
    case 'ORIGIN_MEDIA_BUSY':
      // The client-side fact: another window of this browser holds the media controller and the
      // automatic yield did not succeed, so the retry stays conditioned on it finishing.
      return 'Другое окно этого браузера использует голос. Дождитесь его завершения или закройте это окно, затем повторите попытку.'
    case 'VOICE_CHANNEL_UNAVAILABLE': return 'Вход в этот голосовой канал недоступен. Выберите другой голосовой канал.'
    case 'VOICE_TIMEOUT': return 'Вход в голос временно ограничен администратором. Повторите попытку позже или обратитесь к администратору.'
    case 'VOICE_INTENT_CANCELLED': return 'Восстановление голосового подключения отменено.'
    case 'MAINTENANCE': return 'Новые подключения к голосу приостановлены из-за обслуживания. Повторите попытку позже.'
    case 'MAINTENANCE_UNAVAILABLE': return 'Новые подключения к голосу временно недоступны. Повторите попытку позже.'
    case 'VALIDATION_FAILED': return 'Сервер отклонил запрос подключения к голосу как некорректный.'
  }
  if (cause.status === 401) return sessionMessage
  if (cause.status === 403) return securityMessage
  if (cause.status === 408 || cause.status >= 500) return serviceMessage
  return rejectionMessage
}
