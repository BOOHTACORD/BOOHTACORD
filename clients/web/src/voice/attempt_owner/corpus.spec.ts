import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectLiveKitRoom, type VoiceRoom } from '../livekit_gateway'
import type { VoiceAdmission, VoiceSession } from '../voice_session'

const fixture = vi.hoisted(() => ({
  api: null as unknown as VoiceAdmission,
  makeRoom: null as unknown as () => VoiceRoom,
  session: null as unknown as VoiceSession,
  telemetry: null as unknown as import('../../telemetry/action_scope/session').TelemetrySession,
}))
vi.mock('../voice_session', async importOriginal => {
  const original = await importOriginal<typeof import('../voice_session')>()
  fixture.telemetry = (await import('../../telemetry/action_scope/session')).telemetrySession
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

interface Interleaving { id: string; pause: 'credential' | 'connect'; invariants: { successorRoomRetained: boolean; successorLeaseReleased: boolean; successorDisconnects: number; oldLeaseReleased: boolean; microphonePublished: boolean } }
interface Sequence {
  id: string
  pause: 'credential' | 'connect'
  boundary: 'none' | 'leave' | 'logout' | 'leave-twice' | 'kick' | 'account-switch'
  listen: boolean
  microphoneAllowed: boolean
  outcome: 'ready' | 'cancelled' | 'revoked'
  rooms: number
}
const corpus = JSON.parse(readFileSync(new URL('../../../../../tools/qa/voice_attempt/corpus.json', import.meta.url), 'utf8')) as { version: number; cases: Sequence[]; interleavings: Interleaving[]; recovery_cancellations: { id: string; boundary: string; newAdmissions: number; recovering: boolean }[] }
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
    else if (sequence.boundary === 'account-switch') {
      cancellation.push(Promise.resolve(store.bindControllerAccount('successor-account')))
    }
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
      expect(store.setPushToTalkSession(store.active!, true)).toBe(true)
      expect(store.active?.pushToTalk).toBe(true)
      // UI consumers must not be able to install a phase or replace a lease.
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
      Reflect.set(store, 'state', 'IDLE')
      expect(store.state).toBe('LISTENER')
      Reflect.set(store, 'transferRequired', true)
      expect(store.transferRequired).toBe(false)
      const snapshot = store.active
      Reflect.set(store, 'active', null)
      expect(store.active).toBe(snapshot)
      Reflect.set(store.active!, 'leaseId', 'foreign-lease')
      expect(store.active?.leaseId).toBe('corpus-lease')
      expect(store.active?.room).toBe(room)
      warning.mockRestore()
    } else {
      expect(store.state).toBe(sequence.outcome === 'revoked' ? 'ERROR' : 'IDLE')
      expect(store.disconnectNotice?.reason ?? null).toBe(sequence.outcome === 'revoked' ? 'KICK' : null)
      if (sequence.rooms) expect(disconnect).toHaveBeenCalled()
    }
  } finally { await store.leave(); store.$dispose() }
})


function ownerPorts(lease: string, connect = Promise.resolve()) {
  const started = deferred<void>()
  const disconnect = vi.fn(async () => {})
  const microphone = vi.fn(async (_enabled: boolean) => null)
  const handlers = new Map<string, ((reason?: number) => void)[]>()
  const room = {
    connect: async () => { started.resolve(); await connect },
    disconnect, on: (event: string, handler: (reason?: number) => void) => {
      handlers.set(event, [...handlers.get(event) ?? [], handler]); return room
    },
    switchActiveDevice: async () => true,
    localParticipant: { setMicrophoneEnabled: microphone },
  } as unknown as VoiceRoom
  const api: VoiceAdmission = {
    acquire: vi.fn(async () => ({ id: lease, channelId: 'voice', transferred: false })),
    credential: vi.fn(async () => ({ url: 'wss://corpus.invalid', token: 'synthetic-only', expiresAt: '2026-11-30T00:00:00Z' })),
    release: vi.fn(async () => {}),
  }
  fixture.api = api
  fixture.makeRoom = () => room
  return { room, api, started, disconnect, microphone, emitDisconnected: () => handlers.get('disconnected')?.forEach(handler => handler()) }
}

it('disposal closes the admitted resources and rejects later joins', async () => {
  const ports = ownerPorts('disposed-lease')
  const { useVoiceConnectionStore } = await import('../connection_store')
  const owner = useVoiceConnectionStore()
  await owner.join('voice', false, 'listener')
  const session = fixture.session
  owner.$dispose()
  await vi.waitFor(() => expect(session.active).toBeNull())
  expect(ports.disconnect).toHaveBeenCalledTimes(1)
  expect(ports.api.release).toHaveBeenCalledExactlyOnceWith('disposed-lease')
  await owner.join('another', false, 'listener')
  expect(ports.api.acquire).toHaveBeenCalledTimes(1)
})

it.each(corpus.interleavings)('$id cleans its candidate without closing a successor owner', async sequence => {
  const blocked = deferred<void>()
  const old = ownerPorts('old-lease', sequence.pause === 'connect' ? blocked.promise : Promise.resolve())
  const requested = deferred<void>()
  const credential = old.api.credential
  if (sequence.pause === 'credential') old.api.credential = vi.fn(async lease => { requested.resolve(); await blocked.promise; return credential(lease) })
  const { useVoiceConnectionStore } = await import('../connection_store')
  const first = useVoiceConnectionStore()
  const joining = first.join('voice', false, 'listener')
  await (sequence.pause === 'connect' ? old.started.promise : requested.promise)
  const oldSession = fixture.session
  first.$dispose()
  setActivePinia(createPinia())
  const next = ownerPorts('next-lease')
  const successor = useVoiceConnectionStore()
  try {
    await successor.join('voice', false, 'listener')
    const nextSession = fixture.session
    const snapshot = successor.active!
    expect(snapshot.leaseId).toBe('next-lease')
    const telemetrySession = fixture.telemetry
    const successorMedia = telemetrySession.snapshot().media
    expect(successorMedia).not.toBeNull()
    blocked.resolve()
    await joining
    expect(oldSession.active).toBeNull()
    expect(old.disconnect).toHaveBeenCalledTimes(sequence.pause === 'connect' ? 1 : 0)
    expect(old.api.release).toHaveBeenCalledExactlyOnceWith('old-lease')
    expect(vi.mocked(old.api.release).mock.calls.some(call => call[0] === 'old-lease')).toBe(sequence.invariants.oldLeaseReleased)
    expect(successor.active === snapshot).toBe(sequence.invariants.successorRoomRetained)
    expect(nextSession.active?.room).toBe(next.room)
    expect(telemetrySession.snapshot().media).toBe(successorMedia)
    expect(next.disconnect).toHaveBeenCalledTimes(sequence.invariants.successorDisconnects)
    expect(vi.mocked(next.api.release).mock.calls.some(call => call[0] === 'next-lease')).toBe(sequence.invariants.successorLeaseReleased)
    expect(next.microphone.mock.calls.some(call => call[0] === true)).toBe(sequence.invariants.microphonePublished)
    expect(successor.setPushToTalkSession(snapshot, true)).toBe(true)
    await successor.leave()
    await successor.join('voice', false, 'listener')
    expect(successor.setPushToTalkSession(snapshot, false)).toBe(false)
    expect(successor.active?.pushToTalk).toBeUndefined()
  } finally { blocked.resolve(); await joining; await successor.leave(); successor.$dispose() }
})


it.each(corpus.recovery_cancellations)('$id keeps late release completion cancelled', async sequence => {
  vi.useFakeTimers()
  const ports = ownerPorts('recovery-lease')
  const { defaultAdmission } = await import('../room_admission/defaults')
  const gate = deferred<void>()
  const releaseStarted = deferred<void>()
  const release = vi.spyOn(defaultAdmission, 'release').mockImplementation(async () => { releaseStarted.resolve(); await gate.promise })
  const { useVoiceConnectionStore } = await import('../connection_store')
  const owner = useVoiceConnectionStore()
  owner.bindControllerAccount('corpus-account')
  try {
    await owner.join('voice', false, 'listener')
    const before = vi.mocked(ports.api.acquire).mock.calls.length
    ports.emitDisconnected()
    for (let turn = 0; turn < 16 && !owner.recovering; turn++) await Promise.resolve()
    expect(owner.recovering).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    await releaseStarted.promise
    if (sequence.boundary === 'account-switch') await owner.bindControllerAccount('successor-account')
    else await owner.leave()
    gate.resolve()
    await vi.advanceTimersByTimeAsync(300000)
    expect(vi.mocked(ports.api.acquire).mock.calls.length - before).toBe(sequence.newAdmissions)
    expect(owner.recovering).toBe(sequence.recovering)
    expect(owner.active).toBeNull()
    expect(fixture.session.active).toBeNull()
    expect(owner.state).toBe('IDLE')
    expect(owner.screenState).toBe('IDLE')
    expect(release).toHaveBeenCalledExactlyOnceWith('recovery-lease')
  } finally { gate.resolve(); await owner.leave(); owner.$dispose(); vi.useRealTimers() }
})


it('old SDK disconnect completion cannot clear a newer Room after Leave', async () => {
  const old = ownerPorts('old-lease')
  const observedStop = deferred<void>()
  const leaveStop = deferred<void>()
  let stops = 0
  old.room.stopScreenPreview = vi.fn(() => ++stops === 1 ? observedStop.promise : leaveStop.promise)
  vi.mocked(old.api.acquire).mockResolvedValueOnce({ id: 'old-lease', channelId: 'voice', transferred: false })
    .mockResolvedValue({ id: 'next-lease', channelId: 'next', transferred: false })
  const { useVoiceConnectionStore } = await import('../connection_store')
  const owner = useVoiceConnectionStore()
  await owner.join('voice', false, 'listener')
  old.emitDisconnected()
  const leaving = owner.leave()
  expect(stops).toBe(2)
  leaveStop.resolve()
  await leaving
  const next = ownerPorts('next-lease')
  try {
    await owner.join('next', false, 'listener')
    expect(owner.active?.leaseId).toBe('next-lease')
    expect(owner.active?.room).toBe(next.room)
    observedStop.resolve()
    for (let turn = 0; turn < 16; turn++) await Promise.resolve()
    expect(fixture.session.active?.room).toBe(next.room)
    expect(owner.active?.room).toBe(next.room)
    expect(owner.state).toBe('LISTENER')
    expect(owner.recovering).toBe(false)
    expect(next.disconnect).not.toHaveBeenCalled()
  } finally { observedStop.resolve(); leaveStop.resolve(); await leaving; await owner.leave(); owner.$dispose() }
})

it('Leave remains single-flight while an earlier SDK disconnect settles', async () => {
  const old = ownerPorts('old-lease')
  const observedStop = deferred<void>()
  const leaveStop = deferred<void>()
  let stops = 0
  old.room.stopScreenPreview = vi.fn(() => ++stops === 1 ? observedStop.promise : leaveStop.promise)
  const { useVoiceConnectionStore } = await import('../connection_store')
  const owner = useVoiceConnectionStore()
  await owner.join('voice', false, 'listener')
  old.emitDisconnected()
  const leaving = owner.leave()
  observedStop.resolve()
  try {
    for (let turn = 0; turn < 16; turn++) await Promise.resolve()
    expect(owner.state).toBe('LEAVING')
    await owner.join('next', false, 'listener')
    expect(old.api.acquire).toHaveBeenCalledTimes(1)
    leaveStop.resolve()
    await leaving
    expect(owner.state).toBe('IDLE')
  } finally { observedStop.resolve(); leaveStop.resolve(); await leaving; await owner.leave(); owner.$dispose() }
})


it('old session shutdown preserves a successor diagnostic media context', async () => {
  const blocked = deferred<void>()
  const old = ownerPorts('old-lease')
  old.room.stopScreenPreview = vi.fn(() => blocked.promise)
  const { VoiceSession } = await import('../voice_session')
  const first = new VoiceSession()
  await first.join('voice', false, 'listener')
  const leaving = first.leave()
  const next = ownerPorts('next-lease')
  const successor = new VoiceSession()
  try {
    await successor.join('next', false, 'listener')
    const telemetrySession = fixture.telemetry
    const media = telemetrySession.snapshot().media
    expect(successor.active?.room).toBe(next.room)
    expect(media).not.toBeNull()
    blocked.resolve()
    await leaving
    expect(telemetrySession.snapshot().media).toBe(media)
    expect(successor.active?.room).toBe(next.room)
    expect(next.disconnect).not.toHaveBeenCalled()
    expect(old.api.release).toHaveBeenCalledExactlyOnceWith('old-lease')
    await successor.leave()
    expect(telemetrySession.snapshot().media).toBeNull()
  } finally { blocked.resolve(); await leaving; await successor.leave() }
})


it('initial response binding retains the current diagnostic lease and cleanup', async () => {
  const lease = '22222222-2222-4222-8222-222222222222'
  const ports = ownerPorts(lease)
  const { VoiceSession } = await import('../voice_session')
  const session = new VoiceSession()
  fixture.telemetry.reset()
  vi.mocked(ports.api.acquire).mockImplementation(async () => {
    fixture.telemetry.bindInstallation('11111111-1111-4111-8111-111111111111')
    fixture.telemetry.bind('a'.repeat(32), '1')
    return { id: lease, channelId: 'voice', transferred: false }
  })
  try {
    await session.join('voice', false, 'listener')
    expect(fixture.telemetry.snapshot().leaseId).toBe(lease)
    expect(fixture.telemetry.snapshot().media).toBe(lease.replaceAll('-', ''))
    await session.leave()
    expect(fixture.telemetry.snapshot().media).toBeNull()
  } finally { await session.leave() }
})
