import { describe, expect, it } from 'vitest'
import { VoiceRequestError } from '../admission_client'
import { voiceJoinErrorMessage } from './join_error'

// #965 U18 B packet 11: the capacity/transfer conflicts keep the reached facts distinct — a
// full room, an existing connection in another window or on another device, a busy window of
// this browser and a pending transfer are four different facts; none of them is a raw contract
// code, none claims a transfer or success the owner has not confirmed, and an unknown
// rejection never exposes its code.
const CAPACITY = 'В голосовом канале уже 20 участников.'
const OTHER_DEVICE = 'Голос уже подключён в другом окне или на другом устройстве.'
const BROWSER_BUSY = 'Другое окно этого браузера использует голос. Дождитесь его завершения или закройте это окно, затем повторите попытку.'
const UNKNOWN_REJECTION = 'Сервер отклонил запрос подключения к голосу.'

describe('voice capacity and transfer conflict vocabulary', () => {
  it('states the server conflict fact without the raw code, a capacity claim or a transfer promise', () => {
    const message = voiceJoinErrorMessage(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE', 'voice-elsewhere'))
    expect(message).toBe(OTHER_DEVICE)
    expect(message).not.toContain('ACTIVE_VOICE_LEASE')
    expect(message).not.toContain('20 участников')
    expect(message).not.toMatch(/перенос|повтор|попробуй/)
  })

  it('separates a busy window of this browser from another device and conditions its retry', () => {
    const message = voiceJoinErrorMessage(new VoiceRequestError(409, 'ORIGIN_MEDIA_BUSY'))
    expect(message).toBe(BROWSER_BUSY)
    expect(message).not.toContain('ORIGIN_MEDIA_BUSY')
    expect(message).not.toContain('устройств')
    expect(message).not.toContain('20 участников')
    expect(message).toMatch(/дождитесь|закройте/)
  })

  it('keeps the capacity, device and browser-busy facts pairwise distinct', () => {
    const capacity = voiceJoinErrorMessage(new VoiceRequestError(409, 'VOICE_ROOM_FULL'))
    expect(capacity).toBe(CAPACITY)
    expect(capacity).not.toMatch(/другом|устройств|браузера|перенос/)
    expect(CAPACITY).not.toBe(OTHER_DEVICE)
    expect(OTHER_DEVICE).not.toBe(BROWSER_BUSY)
    expect(CAPACITY).not.toBe(BROWSER_BUSY)
  })

  it('separates the conflict lines from the ran-out deadline and the origin rejection', () => {
    const deadline = voiceJoinErrorMessage(new Error('Превышено время ожидания голосового подключения.'))
    const security = voiceJoinErrorMessage(new VoiceRequestError(403, 'FORBIDDEN'))
    for (const conflict of [
      voiceJoinErrorMessage(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE')),
      voiceJoinErrorMessage(new VoiceRequestError(409, 'ORIGIN_MEDIA_BUSY')),
    ]) {
      expect(conflict).not.toBe(deadline)
      expect(conflict).not.toBe(security)
      expect(conflict).not.toContain('Превышено время')
      expect(conflict).not.toContain('безопасности')
    }
  })

  it('answers an unknown or code-less rejection with a calm line, never the raw code', () => {
    const unknown = voiceJoinErrorMessage(new VoiceRequestError(418, 'SOME_FUTURE_CODE'))
    expect(unknown).toBe(UNKNOWN_REJECTION)
    expect(unknown).not.toContain('SOME_FUTURE_CODE')
    expect(voiceJoinErrorMessage(new VoiceRequestError(404))).toBe(UNKNOWN_REJECTION)
    expect(voiceJoinErrorMessage(new VoiceRequestError(429))).toBe(UNKNOWN_REJECTION)
  })
})