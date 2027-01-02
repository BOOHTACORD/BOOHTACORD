import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { VoiceRoom } from '../livekit_gateway'
import { bindScreenProfile } from '../screen_profile/bind'
import { wireLiveKitRoom } from '../livekit_room_factory'
import { useVoiceConnectionStore } from '../connection_store'

const live = vi.hoisted(() => ({ room: null as unknown as VoiceRoom }))
vi.mock('../voice_session', async importOriginal => {
  const original = await importOriginal<typeof import('../voice_session')>()
  const { defaultAdmission } = await import('../room_admission/defaults')
  return { ...original, VoiceSession: class extends original.VoiceSession {
    constructor() {
      super({
        acquire: async channelId => ({ id: channelId, channelId, transferred: false }),
        credential: async () => ({ url: 'wss://test.invalid', token: 'test', expiresAt: '' }),
        release: defaultAdmission.release,
      }, async (_, __, mode) => ({ room: live.room, microphone: mode === 'listener' ? 'MUTED' : 'PUBLISHED' }))
    }
  } }
})
vi.mock('../../identity/current_session', () => ({ loadCurrentSession: async () => ({ accountId: 'test' }) }))

let sid: string | undefined
const preview = vi.fn(async () => {})
const metadata = vi.fn(async () => {})
const disconnect = vi.fn(async () => { sid = undefined })
const release = vi.fn()
const stop = vi.fn(async () => {})

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
  sid = 'PA_test-1'
  live.room = wireLiveKitRoom({
    readScreenDiagnostics: vi.fn(), connect: vi.fn(), on: vi.fn(), disconnect, stopScreenPreview: preview,
    clearScreenProfileMetadata: metadata, readConnectedParticipantSid: () => sid,
  } as unknown as VoiceRoom, {
    clear: vi.fn(), refresh: vi.fn(), subscribeMicrophones: vi.fn(),
    seedVoiceParticipantSounds: vi.fn(), resetVoiceParticipantSounds: vi.fn(),
  })
  bindScreenProfile(live.room, () => undefined)
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
    release(init?.method, new Headers(init?.headers).get('X-Voice-Leave-Participant'))
    return new Response(null, { status: 204 })
  })
})
afterEach(() => vi.restoreAllMocks())

async function join(mode: 'listener' | 'with-microphone' = 'listener') {
  const store = useVoiceConnectionStore()
  store.bindControllerAccount('test')
  await store.join('voice', false, mode)
  expect(store.active?.leaseId).toBe('voice')
  return store
}

it.each(['listener', 'with-microphone'] as const)('attests the original %s on manual leave only', async mode => {
  const store = await join(mode)
  await Promise.all([store.leaveByUser(stop), store.leaveByUser(stop)])
  expect(stop).toHaveBeenCalledBefore(preview)
  expect(disconnect).toHaveBeenCalledBefore(release)
  expect(release).toHaveBeenCalledExactlyOnceWith('DELETE', 'PA_test-1')
})

it.each(['cleanup', 'unknown', 'reconnected', 'disconnected', 'kick'])('does not attest %s', async reason => {
  const store = await join()
  if (reason === 'unknown') sid = undefined
  if (reason === 'reconnected') preview.mockImplementationOnce(async () => { sid = 'PA_replacement' })
  if (reason === 'disconnected') metadata.mockImplementationOnce(async () => { sid = undefined })
  if (reason === 'kick') disconnect.mockImplementationOnce(async () => { await store.revokeLease('voice', 'KICK') })
  if (reason === 'cleanup') await store.leave()
  else await store.leaveByUser(stop)
  expect(release).toHaveBeenCalledExactlyOnceWith('DELETE', null)
})

it('never carries an old click into a successor while activation stops', async () => {
  const store = await join()
  await store.leaveByUser(async () => {
    await store.leave()
    sid = 'PA_replacement'
    await store.join('next', false, 'listener')
  })
  expect(store.active?.leaseId).toBe('next')
  expect(release).toHaveBeenCalledExactlyOnceWith('DELETE', null)
  await store.leave()
})
