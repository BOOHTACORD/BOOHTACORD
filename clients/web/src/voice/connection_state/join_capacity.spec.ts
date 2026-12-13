import { expect, it, vi } from 'vitest'
import { VoiceRequestError } from '../admission_client'
import { joinedSession, setup, type SessionJoin } from './join_fixture'

it('explains a full room and lets the listener retry without transfer', async () => {
  const sessionJoin = vi.fn<SessionJoin>()
    .mockRejectedValueOnce(new VoiceRequestError(409, 'VOICE_ROOM_FULL'))
    .mockResolvedValueOnce(joinedSession)
  const { active, error, join, state, transferRequired } = setup(sessionJoin, vi.fn(async () => true))

  await join('voice-target', false, 'listener')

  expect(sessionJoin).toHaveBeenCalledOnce()
  expect(transferRequired.value).toBe(false)
  expect(error.value).toBe('В голосовом канале уже 20 участников.')

  await join('voice-target', false, 'listener')

  expect(sessionJoin).toHaveBeenNthCalledWith(2, 'voice-target', false, 'listener', expect.any(Function), undefined, expect.any(Object))
  expect(active.value).toBe(joinedSession)
  expect(state.value).toBe('LISTENER')
})
