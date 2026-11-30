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

it.each(['KICK', 'VOLUNTARY_LEAVE', 'TRANSFER', 'CHANNEL_CLOSED'] as const)(
  'ignores an unrelated old lease %s while recovery is waiting', async reason => {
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
    expect(store.recovering).toBe(true)
    expect(await store.revokeLease('unrelated-historical-lease', reason)).toBe(false)
    expect(store.recovering).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(fixture.join.mock.calls.length).toBeGreaterThan(2)
    await store.leave()
  },
)
