import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectLiveKitRoom, type VoiceRoom } from '../livekit_gateway'
import type { VoiceAdmission, VoiceSession } from '../voice_session'

const fixture = vi.hoisted(() => ({
  api: null as unknown as VoiceAdmission,
  makeRoom: null as unknown as () => VoiceRoom,
  session: null as unknown as VoiceSession,
}))
vi.mock('../voice_session', async importOriginal => {
  const original = await importOriginal<typeof import('../voice_session')>()
  return { ...original, VoiceSession: class extends original.VoiceSession {
    constructor() {
      super(fixture.api, (credential, processing, mode, device, options) =>
        connectLiveKitRoom(credential, fixture.makeRoom, processing, undefined, mode, device, options))
      fixture.session = this
    }
  } }
})
vi.mock('../../identity/current_session', () => ({
  loadCurrentSession: async () => ({ accountId: 'corpus-account' }),
}))

interface Sequence {
  id: string
  pause: 'credential' | 'connect'
  boundary: 'none' | 'leave' | 'logout' | 'leave-twice' | 'kick'
  listen: boolean
  microphoneAllowed: boolean
  outcome: 'ready' | 'cancelled' | 'revoked'
  rooms: number
}
const corpus = JSON.parse(readFileSync(new URL('../../../../../tools/qa/voice_attempt/corpus.json', import.meta.url), 'utf8')) as { version: number; cases: Sequence[] }
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => { setActivePinia(createPinia()); vi.resetModules() })
afterEach(() => vi.restoreAllMocks())

it.each(corpus.cases)('$id preserves the shared attempt contract', async sequence => {
  expect(corpus.version).toBe(1)
  const requested = deferred<void>()
  const credential = deferred<Awaited<ReturnType<VoiceAdmission['credential']>>>()
  const connecting = deferred<void>()
  const started = deferred<void>()
  const microphone = vi.fn(async (_enabled: boolean) => null)
  const disconnect = vi.fn(async () => {})
  const room = {
    connect: async () => { started.resolve(); await connecting.promise },
    disconnect, on: () => room,
    switchActiveDevice: async () => true,
    localParticipant: { setMicrophoneEnabled: microphone },
  } as unknown as VoiceRoom
  fixture.api = {
    acquire: vi.fn(async () => ({ id: 'corpus-lease', channelId: 'voice', transferred: false })),
    credential: vi.fn(() => { requested.resolve(); return credential.promise }),
    release: vi.fn(async () => {}),
  }
  const makeRoom = vi.fn(() => room)
  fixture.makeRoom = makeRoom
  const { useVoiceConnectionStore } = await import('../connection_store')
  const store = useVoiceConnectionStore()
  store.bindControllerAccount('corpus-account')
  const joining = store.join('voice', false, sequence.listen ? 'listener' : 'with-microphone')
  const supplyCredential = () => credential.resolve({
    url: 'wss://corpus.invalid', token: 'synthetic-only', expiresAt: '2026-11-30T00:00:00Z',
    microphoneAllowed: sequence.microphoneAllowed,
  })
  try {
    await requested.promise
    if (sequence.pause === 'connect') { supplyCredential(); await started.promise }
    const cancellation: Promise<unknown>[] = []
    if (sequence.boundary === 'kick') cancellation.push(store.revokeLease('corpus-lease', 'KICK'))
    else if (sequence.boundary !== 'none') {
      cancellation.push(store.leave())
      if (sequence.boundary === 'logout') store.bindControllerAccount('')
      if (sequence.boundary === 'leave-twice') cancellation.push(store.leave())
    }
    if (sequence.pause === 'credential') supplyCredential()
    connecting.resolve()
    await Promise.all([joining, ...cancellation])
    expect(makeRoom).toHaveBeenCalledTimes(sequence.rooms)
    expect(microphone.mock.calls.some(call => call[0] === true)).toBe(false)
    expect(Boolean(store.active)).toBe(sequence.outcome === 'ready')
    expect(Boolean(fixture.session.active)).toBe(sequence.outcome === 'ready')
    if (sequence.outcome === 'ready') {
      expect(store.active?.leaseId).toBe('corpus-lease')
      expect(store.state).toBe('LISTENER')
    } else {
      expect(store.state).toBe(sequence.outcome === 'revoked' ? 'ERROR' : 'IDLE')
      expect(store.disconnectNotice?.reason ?? null).toBe(sequence.outcome === 'revoked' ? 'KICK' : null)
      if (sequence.rooms) expect(disconnect).toHaveBeenCalled()
    }
  } finally { await store.leave(); store.$dispose() }
})
