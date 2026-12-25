import { expect, it, vi } from 'vitest'
import { VoiceRequestError } from '../admission_client'
import type { ActiveVoiceSession } from '../voice_session'
import { joinedSession, setup, type SessionJoin } from './join_fixture'

// #965 U18 B packet 11: the owner funnel carries the conflict lines into the error ref — the
// typed conflict detection, the single automatic transfer retry and the recovery no-transfer
// rule stay intact, no success is announced before the owner confirms the session, and the
// surface never receives a raw contract code.
const OTHER_DEVICE = 'Голос уже подключён в другом окне или на другом устройстве.'
const BROWSER_BUSY = 'Другое окно этого браузера использует голос. Дождитесь его завершения или закройте это окно, затем повторите попытку.'

it('surfaces the busy-window fact when the browser controller never yields, without calling admission', async () => {
  const sessionJoin = vi.fn<SessionJoin>()
  const { error, join, state, transferRequired } = setup(sessionJoin, vi.fn(async () => false))

  await join('voice-target', false, 'listener')

  expect(sessionJoin).not.toHaveBeenCalled()
  expect(state.value).toBe('ERROR')
  expect(transferRequired.value).toBe(false)
  expect(error.value).toBe(BROWSER_BUSY)
  expect(error.value).not.toContain('ORIGIN_MEDIA_BUSY')
})

it('keeps the recovery conflict a no-transfer error on the canonical device line', async () => {
  const sessionJoin = vi.fn<SessionJoin>().mockRejectedValue(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE', 'voice-origin'))
  const { active, error, join, state } = setup(sessionJoin, vi.fn(async () => true))

  await join('voice-target', false, 'listener', false, true)

  expect(sessionJoin).toHaveBeenCalledOnce()
  expect(sessionJoin).toHaveBeenCalledWith('voice-target', false, 'listener', expect.any(Function), undefined, expect.any(Object))
  expect(active.value).toBeNull()
  expect(state.value).toBe('ERROR')
  expect(error.value).toBe(OTHER_DEVICE)
  expect(error.value).not.toContain('ACTIVE_VOICE_LEASE')
})

it('announces no success while a transfer is pending and settles the refused-transfer conflict without a raw code', async () => {
  let rejectFirst!: (reason: unknown) => void
  let rejectSecond!: (reason: unknown) => void
  const sessionJoin = vi.fn<SessionJoin>()
    .mockImplementationOnce((): Promise<ActiveVoiceSession> => new Promise((_resolve, reject) => { rejectFirst = reject }))
    .mockImplementationOnce((): Promise<ActiveVoiceSession> => new Promise((_resolve, reject) => { rejectSecond = reject }))
  const { active, error, join, state, transferRequired } = setup(sessionJoin, vi.fn(async () => true))

  const joining = join('voice-target', false, 'listener')
  await vi.waitFor(() => expect(sessionJoin).toHaveBeenCalledOnce())
  expect(state.value).toBe('JOINING')
  expect(active.value).toBeNull()
  expect(error.value).toBeNull()

  rejectFirst(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE', 'voice-origin'))
  await vi.waitFor(() => expect(sessionJoin).toHaveBeenCalledTimes(2))
  expect(sessionJoin.mock.calls[1][1]).toBe(true)
  expect(transferRequired.value).toBe(true)
  expect(active.value).toBeNull()
  expect(error.value).toBeNull()

  rejectSecond(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE', 'voice-origin'))
  await joining
  expect(active.value).toBeNull()
  expect(state.value).toBe('ERROR')
  expect(transferRequired.value).toBe(false)
  expect(error.value).toBe(OTHER_DEVICE)
  expect(error.value).not.toContain('ACTIVE_VOICE_LEASE')
})

it('still confirms the session after a successful automatic transfer', async () => {
  const sessionJoin = vi.fn<SessionJoin>()
    .mockRejectedValueOnce(new VoiceRequestError(409, 'ACTIVE_VOICE_LEASE', 'voice-origin'))
    .mockResolvedValueOnce(joinedSession)
  const { active, error, join, state, transferRequired } = setup(sessionJoin, vi.fn(async () => true))

  await join('voice-target', false, 'listener')

  expect(sessionJoin).toHaveBeenCalledTimes(2)
  expect(sessionJoin.mock.calls[1][1]).toBe(true)
  expect(active.value).toBe(joinedSession)
  expect(state.value).toBe('LISTENER')
  expect(transferRequired.value).toBe(false)
  expect(error.value).toBeNull()
})