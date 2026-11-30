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

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('voice recovery authorization', () => {
  it('releases the exact newly acquired lease before the next recovery attempt', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.join.mockReset()
      .mockResolvedValueOnce({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
      .mockImplementation(async () => {
        fixture.observer?.admitted('failed-lease', 'voice-1')
        throw new Error('credential request timed out')
      })
    const requests = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(3000)
    expect(requests.mock.calls.map(call => String(call[0]))).toContain('/api/v1/voice/leases/failed-lease')
    await store.leave()
  })
  it('ignores a delayed voluntary release of a failed recovery lease', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.join.mockReset()
      .mockResolvedValueOnce({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
      .mockImplementation(async () => {
        fixture.observer?.admitted('failed-lease', 'voice-1')
        throw new Error('SFU unavailable')
      })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(1000)
    expect(store.state).toBe('RECONNECTING')
    await store.revokeLease('failed-lease', 'VOLUNTARY_LEAVE')
    expect(store.state).toBe('RECONNECTING')
    await vi.advanceTimersByTimeAsync(2000)
    expect(fixture.join.mock.calls.length).toBeGreaterThan(2)
    await store.leave()
  })

  it('still stops recovery for a server kick of that lease', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    fixture.report.mockClear()
    fixture.join.mockReset()
      .mockResolvedValueOnce({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
      .mockImplementation(async () => {
        fixture.observer?.admitted('failed-lease', 'voice-1')
        throw new Error('SFU unavailable')
      })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(1000)
    await store.revokeLease('failed-lease', 'KICK')
    expect(store.state).toBe('ERROR')
    expect(fixture.report.mock.calls.map(call => call[0])).toContainEqual(expect.objectContaining({ event: 'terminal', reason: 'access' }))
    await vi.advanceTimersByTimeAsync(60000)
    expect(fixture.join).toHaveBeenCalledTimes(2)
  })

  it('keeps a new recovery attempt when a prior own release arrives during join', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    let rejectJoin!: (cause: Error) => void
    fixture.join.mockReset()
      .mockResolvedValueOnce({ channelId: 'voice-1', leaseId: 'old', microphone: 'PUBLISHED', room: {}, screenProfile: null })
      .mockImplementationOnce(async () => { fixture.observer?.admitted('failed-lease', 'voice-1'); throw new Error('SFU down') })
      .mockImplementationOnce(() => {
        fixture.observer?.admitted('next-lease', 'voice-1')
        return new Promise((_, reject) => { rejectJoin = reject })
      })
      .mockRejectedValue(new Error('SFU down'))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
    const store = useVoiceConnectionStore()
    await store.join('voice-1')
    fixture.observer?.disconnected(3)
    await vi.advanceTimersByTimeAsync(3000)
    expect(store.state).toBe('JOINING')
    expect(store.recovering).toBe(true)
    await store.revokeLease('failed-lease', 'VOLUNTARY_LEAVE')
    rejectJoin(new Error('SFU down'))
    await vi.advanceTimersByTimeAsync(1)
    expect(store.state).toBe('RECONNECTING')
    await store.leave()
    expect(store.recovering).toBe(false)
  })
})
