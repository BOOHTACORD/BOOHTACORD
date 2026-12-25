import { describe, expect, it } from 'vitest'
import { VoiceRequestError } from '../admission_client'
import { voiceJoinErrorMessage } from './join_error'

// #965 U18 B packet 10: the join error mapping keeps every reached fact distinct — definite
// denials name a reason and an allowed step, the origin rejection promises no retry, the
// ran-out deadline stays an uncertain wait, a cancellation is not a rejection, and no line
// exposes arbitrary technical text or claims a server commit that was not observed.
const SECURITY = 'Сервер отклонил подключение по настройкам безопасности. Откройте приложение по его основному адресу или обратитесь к администратору.'

describe('voice join error vocabulary', () => {
  it('answers a session denial with the re-login step and no blind retry', () => {
    expect(voiceJoinErrorMessage(new VoiceRequestError(401, 'UNAUTHENTICATED'))).toBe('Сессия завершена. Войдите снова.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(401))).toBe('Сессия завершена. Войдите снова.')
  })

  it('answers the origin rejection without offering a retry', () => {
    const message = voiceJoinErrorMessage(new VoiceRequestError(403, 'FORBIDDEN'))
    expect(message).toBe(SECURITY)
    expect(voiceJoinErrorMessage(new VoiceRequestError(403))).toBe(SECURITY)
    expect(message).not.toMatch(/повтор|попробуй/)
  })

  it('keeps maintenance and unavailable admission distinct', () => {
    expect(voiceJoinErrorMessage(new VoiceRequestError(503, 'MAINTENANCE'))).toBe('Новые подключения к голосу приостановлены из-за обслуживания. Повторите попытку позже.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(503, 'MAINTENANCE_UNAVAILABLE'))).toBe('Новые подключения к голосу временно недоступны. Повторите попытку позже.')
  })

  it('names the unavailable channel and the admin restriction without mixing them with the deadline', () => {
    expect(voiceJoinErrorMessage(new VoiceRequestError(409, 'VOICE_CHANNEL_UNAVAILABLE'))).toBe('Вход в этот голосовой канал недоступен. Выберите другой голосовой канал.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(409, 'VOICE_TIMEOUT'))).toBe('Вход в голос временно ограничен администратором. Повторите попытку позже или обратитесь к администратору.')
  })

  it('settles a cancelled recovery intent as a cancellation, not a rejection', () => {
    expect(voiceJoinErrorMessage(new VoiceRequestError(409, 'VOICE_INTENT_CANCELLED'))).toBe('Восстановление голосового подключения отменено.')
  })

  it('answers a malformed request and a service failure without raw codes', () => {
    expect(voiceJoinErrorMessage(new VoiceRequestError(400, 'VALIDATION_FAILED'))).toBe('Сервер отклонил запрос подключения к голосу как некорректный.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(500, 'INTERNAL'))).toBe('Сервис временно не отвечает. Попробуйте позже.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(500))).toBe('Сервис временно не отвечает. Попробуйте позже.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(408))).toBe('Сервис временно не отвечает. Попробуйте позже.')
  })

  it('keeps the capacity line separate from the device and browser-busy conflicts', () => {
    const full = voiceJoinErrorMessage(new VoiceRequestError(409, 'VOICE_ROOM_FULL'))
    expect(full).toBe('В голосовом канале уже 20 участников.')
    expect(full).not.toMatch(/другом|перенос|устройств|браузера/)
    // #965 U18 B packet 11: the conflict lines carry the reached facts, never the raw codes.
    expect(voiceJoinErrorMessage(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE'))).toBe('Голос уже подключён в другом окне или на другом устройстве.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(409, 'ORIGIN_MEDIA_BUSY'))).toBe('Другое окно этого браузера использует голос. Дождитесь его завершения или закройте это окно, затем повторите попытку.')
    expect(voiceJoinErrorMessage(new VoiceRequestError(418, 'SOME_FUTURE_CODE'))).toBe('Сервер отклонил запрос подключения к голосу.')
  })

  it('explains a microphone permission refusal with the safe paths', () => {
    const denial = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
    const message = voiceJoinErrorMessage(denial)
    expect(message).toBe('Браузер запретил доступ к микрофону. Разрешите его в настройках сайта и повторите попытку или подключитесь без микрофона.')
    expect(message).not.toContain('Permission denied')
  })

  it('keeps the ran-out deadline an uncertain wait and the cancellation its own fact', () => {
    const deadline = voiceJoinErrorMessage(new Error('Превышено время ожидания голосового подключения.'))
    expect(deadline).toBe('Превышено время ожидания голосового подключения. Проверьте состояние подключения перед повторным входом.')
    expect(deadline).not.toMatch(/не удалось|отклонён/)
    expect(voiceJoinErrorMessage(new Error('Голосовое подключение отменено.'))).toBe('Голосовое подключение отменено.')
  })

  it('replaces arbitrary technical text with the safe contextual line', () => {
    for (const cause of [new TypeError('Failed to fetch'), new Error('websocket: was not connected'), new Error('')]) {
      expect(voiceJoinErrorMessage(cause)).toBe('Не удалось подключиться к голосовому каналу.')
    }
  })
})
