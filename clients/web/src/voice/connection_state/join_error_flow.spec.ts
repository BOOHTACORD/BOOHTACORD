import { expect, it, vi } from 'vitest'
import { VoiceRequestError } from '../admission_client'
import { setup, type SessionJoin } from './join_fixture'

// #965 U18 B packet 10: the owner funnel carries the mapped line into the error ref — a
// rejected admission settles on ERROR with the canonical text, a 403 never triggers the
// transfer retry, and arbitrary transport text never reaches the surface.
it('maps a 403 admission rejection onto the security line without a transfer retry', async () => {
  const sessionJoin = vi.fn<SessionJoin>().mockRejectedValue(new VoiceRequestError(403, 'FORBIDDEN'))
  const { error, join, state, transferRequired, joinOutcome } = setup(sessionJoin)

  await join('voice-target', false, 'listener')

  expect(sessionJoin).toHaveBeenCalledOnce()
  expect(sessionJoin).toHaveBeenCalledWith('voice-target', false, 'listener', expect.any(Function), undefined, expect.any(Object))
  expect(state.value).toBe('ERROR')
  expect(transferRequired.value).toBe(false)
  expect(joinOutcome.value).toEqual({ kind: 'denied', channelId: 'voice-target' })
  expect(error.value).toBe('Сервер отклонил подключение по настройкам безопасности. Откройте приложение по его основному адресу или обратитесь к администратору.')
})

it('clears the channel-specific denial when a new attempt starts', async () => {
  const sessionJoin = vi.fn<SessionJoin>()
    .mockRejectedValueOnce(new VoiceRequestError(403, 'FORBIDDEN'))
    .mockRejectedValueOnce(new VoiceRequestError(409, 'VOICE_ROOM_FULL'))
  const { join, joinOutcome } = setup(sessionJoin)
  await join('first-room')
  expect(joinOutcome.value).toEqual({ kind: 'denied', channelId: 'first-room' })
  await join('other-room')
  expect(joinOutcome.value).toBeNull()
})

it('keeps the ran-out deadline and an unknown transport failure distinct on the error ref', async () => {
  const deadline = vi.fn<SessionJoin>().mockRejectedValue(new Error('Превышено время ожидания голосового подключения.'))
  const first = setup(deadline)
  await first.join('voice-target', false, 'listener')
  expect(first.error.value).toBe('Превышено время ожидания голосового подключения. Проверьте состояние подключения перед повторным входом.')
  expect(first.state.value).toBe('ERROR')
  expect(first.joinOutcome.value).toEqual({ kind: 'timeout', channelId: 'voice-target' })

  const unknown = vi.fn<SessionJoin>().mockRejectedValue(new TypeError('Failed to fetch'))
  const second = setup(unknown)
  await second.join('voice-target', false, 'listener')
  expect(second.error.value).toBe('Не удалось подключиться к голосовому каналу.')
  expect(second.error.value).not.toContain('Failed to fetch')
  expect(second.joinOutcome.value).toBeNull()
})

it('maps a microphone permission refusal that surfaces as a join error onto its safe line', async () => {
  const sessionJoin = vi.fn<SessionJoin>().mockRejectedValue(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }))
  const { error, join, state } = setup(sessionJoin)

  await join('voice-target', false, 'with-microphone')

  expect(state.value).toBe('ERROR')
  expect(error.value).toBe('Браузер запретил доступ к микрофону. Разрешите его в настройках сайта и повторите попытку или подключитесь без микрофона.')
})
