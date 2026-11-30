import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({
  observer: null as null | { disconnected(reason?: number): void; admitted(lease: string, channel: string): void },
  join: vi.fn(),
  report: vi.fn((_record: Record<string, unknown>) => undefined),
  source: { cards: vi.fn(() => []), onChange: vi.fn(() => () => undefined) },
  screens: { cards: vi.fn(() => []), watchers: vi.fn(() => []), ownerWatchers: vi.fn(() => []), onChange: vi.fn(() => () => undefined), stop: vi.fn(), selectedId: null, selectedAccountId: null, ended: false, setAudioVolume: vi.fn() },
}))
vi.mock('./recovery_telemetry/submit', () => ({ reportRecovery: fixture.report }))
vi.mock('../identity/current_session', () => ({ loadCurrentSession: vi.fn().mockResolvedValue({ accountId: 'account-1' }) }))
vi.mock('./voice_session', () => ({
  VoiceSession: class {
    audioProcessing = { diagnostics: { supported: false } }
    screen = {}
    join = fixture.join
    get active() { return null }
    participantCards = () => fixture.source
    remoteVoices = () => null
    screenViewer = () => fixture.screens
    setAudioProcessing = vi.fn()
    setConnectionObserver = (observer: typeof fixture.observer) => { fixture.observer = observer }
  },
}))
import { useVoiceConnectionStore } from './connection_store'
import { defaultAdmission } from './room_admission/defaults'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('voice recovery release authorization', () => {
  it('finishes Leave after a stalled recovery lease request reaches its deadline', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.join.mockReset()
      .mockResolvedValueOnce({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
      .mockImplementationOnce(async () => {
        await defaultAdmission.acquire('voice-1', false)
        throw new Error('unexpected lease response')
      })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      return await new Promise<Response>(() => {})
    })
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(1000)
    expect(store.state).toBe('JOINING')
    const leaving = store.leave()
    await vi.advanceTimersByTimeAsync(5000)
    await leaving
    expect(store.state).toBe('IDLE')
    expect(store.error).toBeNull()
  })
  it.each([401, 403])('stops visibly when release is rejected with %s', async status => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.join.mockReset().mockResolvedValue({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    expect(store.state).toBe('RECONNECTING')
    await vi.advanceTimersByTimeAsync(1000)
    expect(store.state).toBe('ERROR')
    expect(store.error).toBeTruthy()
    await vi.advanceTimersByTimeAsync(60000)
    expect(fixture.join).toHaveBeenCalledTimes(1)
  })

  it('does not show a stale rejection after the user leaves', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.join.mockReset().mockResolvedValue({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
    let respond!: (response: Response) => void
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(resolve => { respond = resolve }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(1000)
    await store.leave()
    respond(new Response('{}', { status: 403 }))
    await vi.advanceTimersByTimeAsync(1)
    expect(store.state).toBe('IDLE')
    expect(store.error).toBeNull()
  })
})
