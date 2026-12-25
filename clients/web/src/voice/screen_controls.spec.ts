import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { createScreenControls, type ScreenShareState } from './screen_controls'
import { unknownScreenDiagnostics } from './screen_diagnostics'
import { ScreenPublisherOperationError } from './screen_publisher/adapter'

describe('screen controls', () => {
  it('does not overlap periodic screen measurements', async () => {
    let finishRead: ((value: ReturnType<typeof unknownScreenDiagnostics>) => void) | undefined
    const session = {
      readScreenDiagnostics: vi.fn(() => new Promise<ReturnType<typeof unknownScreenDiagnostics>>((resolve) => { finishRead = resolve })),
      startScreen: vi.fn(), stopScreen: vi.fn(),
    }
    const controls = createScreenControls(session, ref({}), ref(null), ref(null), ref<ScreenShareState>('SHARING'), ref(unknownScreenDiagnostics()), ref(null))

    const first = controls.refreshScreenDiagnostics()
    await controls.refreshScreenDiagnostics()
    expect(session.readScreenDiagnostics).toHaveBeenCalledOnce()
    finishRead?.(unknownScreenDiagnostics())
    await first
  })

  it('keeps screen sharing active while warning that the browser supplied no audio track', async () => {
    const screenDiagnostics = ref(unknownScreenDiagnostics())
    const screenError = ref<string | null>(null)
    const screenNotice = ref<string | null>(null)
    const screenProfile = ref(null)
    const screenState = ref<'IDLE' | 'STARTING' | 'SHARING' | 'STOPPING' | 'ERROR'>('IDLE')
    const session = {
      readScreenDiagnostics: vi.fn(),
      startScreen: vi.fn().mockResolvedValue({ audioTrack: 'ABSENT', connectionQuality: 'GOOD', measured: null, source: 'ACTIVE' }),
      stopScreen: vi.fn(),
    }
    const controls = createScreenControls(session, ref({}), screenError, screenProfile, screenState, screenDiagnostics, screenNotice)

    await controls.startScreen('P1080_60')

    expect(screenDiagnostics.value.audioTrack).toBe('ABSENT')
    expect(screenError.value).toContain('без аудиодорожки')
    expect(screenState.value).toBe('SHARING')
  })

  it('changes the active profile without starting a second capture', async () => {
    const profile = ref<'P720_15' | 'P1080_30' | null>('P720_15')
    const state = ref<ScreenShareState>('SHARING')
    const session = {
      readScreenDiagnostics: vi.fn(), startScreen: vi.fn(), stopScreen: vi.fn(),
      updateScreenProfile: vi.fn().mockResolvedValue(unknownScreenDiagnostics()),
    }
    const controls = createScreenControls(session, ref({}), ref(null), profile, state, ref(unknownScreenDiagnostics()), ref(null))

    await controls.startScreen('P1080_30')

    expect(session.updateScreenProfile).toHaveBeenCalledWith('P1080_30')
    expect(session.startScreen).not.toHaveBeenCalled()
    expect(state.value).toBe('SHARING')
    expect(profile.value).toBe('P1080_30')
  })

  it('clears a finished source after an explicit measurement refresh', async () => {
    const screenDiagnostics = ref(unknownScreenDiagnostics())
    const screenError = ref<string | null>(null)
    const screenNotice = ref<string | null>(null)
    const screenProfile = ref(null)
    const screenState = ref<'IDLE' | 'STARTING' | 'SHARING' | 'STOPPING' | 'ERROR'>('IDLE')
    const session = {
      readScreenDiagnostics: vi.fn().mockResolvedValue({ audioTrack: 'PRESENT', connectionQuality: 'LOST', measured: null, source: 'ENDED' }),
      startScreen: vi.fn().mockResolvedValue({ audioTrack: 'PRESENT', connectionQuality: 'GOOD', measured: null, source: 'ACTIVE' }),
      stopScreen: vi.fn(),
    }
    const controls = createScreenControls(session, ref({}), screenError, screenProfile, screenState, screenDiagnostics, screenNotice)

    await controls.startScreen('P720_30')
    await controls.refreshScreenDiagnostics()

    expect(screenDiagnostics.value.source).toBe('UNKNOWN')
    expect(screenError.value).toBeNull()
    expect(screenNotice.value).toContain('завершён')
    expect(screenState.value).toBe('IDLE')
    expect(screenProfile.value).toBeNull()
    expect(session.stopScreen).toHaveBeenCalledOnce()
  })

  it('treats the browser ending capture as a normal stop, including while a read is pending', async () => {
    const screenDiagnostics = ref(unknownScreenDiagnostics())
    const screenError = ref<string | null>(null)
    const screenNotice = ref<string | null>(null)
    const screenProfile = ref<'P720_30' | null>(null)
    const screenState = ref<ScreenShareState>('IDLE')
    const listeners = new Set<() => void>()
    let rejectRead: ((reason: unknown) => void) | undefined
    const session = {
      readScreenDiagnostics: vi.fn(() => new Promise<ReturnType<typeof unknownScreenDiagnostics>>((_resolve, reject) => {
        rejectRead = reject
      })),
      startScreen: vi.fn().mockResolvedValue({ audioTrack: 'PRESENT', connectionQuality: 'GOOD', measured: null, source: 'ACTIVE' }),
      stopScreen: vi.fn(),
      onScreenEnded(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener) },
    }
    const controls = createScreenControls(session, ref({}), screenError, screenProfile, screenState, screenDiagnostics, screenNotice)

    await controls.startScreen('P720_30')
    const refresh = controls.refreshScreenDiagnostics()
    for (const listener of [...listeners]) listener()
    rejectRead?.(new Error('capture already ended'))
    await refresh

    expect(screenState.value).toBe('IDLE')
    expect(screenProfile.value).toBeNull()
    expect(screenDiagnostics.value.source).toBe('UNKNOWN')
    expect(screenError.value).toBeNull()
    expect(screenNotice.value).toContain('завершён')
  })

  // #965 U18 B packet 5 (packet-4 follow-up): the cancelled picker and the ended browser source
  // are ordinary outcomes — they settle on the neutral notice channel while screenError stays
  // null, and no later action or session boundary carries a stale outcome into the next attempt.
  describe('screen publisher outcome notices', () => {
    it('settles a cancelled picker selection as a neutral notice without an error', async () => {
      const screenError = ref<string | null>(null)
      const screenNotice = ref<string | null>(null)
      const screenProfile = ref<'P720_30' | null>(null)
      const screenState = ref<ScreenShareState>('IDLE')
      const session = {
        readScreenDiagnostics: vi.fn(), stopScreen: vi.fn(),
        startScreen: vi.fn().mockRejectedValue(Object.assign(new Error('dismissed'), { name: 'AbortError' })),
      }
      const controls = createScreenControls(session, ref({}), screenError, screenProfile, screenState, ref(unknownScreenDiagnostics()), screenNotice)

      await controls.startScreen('P720_30')

      expect(screenState.value).toBe('IDLE')
      expect(screenProfile.value).toBeNull()
      expect(screenError.value).toBeNull()
      expect(screenNotice.value).toContain('Выбор источника отменён')
    })

    it('settles the wrapped publisher cancel outcome the same way', async () => {
      const screenNotice = ref<string | null>(null)
      const session = {
        readScreenDiagnostics: vi.fn(), stopScreen: vi.fn(),
        startScreen: vi.fn().mockRejectedValue(new ScreenPublisherOperationError('cancel', 'synthetic cancel', undefined, Object.assign(new Error('dismissed'), { name: 'AbortError' }))),
      }
      const controls = createScreenControls(session, ref({}), ref(null), ref(null), ref<ScreenShareState>('IDLE'), ref(unknownScreenDiagnostics()), screenNotice)

      await controls.startScreen('P720_30')

      expect(screenNotice.value).toContain('Выбор источника отменён')
    })

    it('clears a settled outcome notice when a new start begins', async () => {
      const screenNotice = ref<string | null>(null)
      const screenState = ref<ScreenShareState>('IDLE')
      const session = {
        readScreenDiagnostics: vi.fn(), stopScreen: vi.fn(),
        startScreen: vi.fn()
          .mockRejectedValueOnce(Object.assign(new Error('dismissed'), { name: 'AbortError' }))
          .mockResolvedValue({ audioTrack: 'PRESENT', connectionQuality: 'GOOD', measured: null, source: 'ACTIVE' }),
      }
      const controls = createScreenControls(session, ref({}), ref(null), ref(null), screenState, ref(unknownScreenDiagnostics()), screenNotice)

      await controls.startScreen('P720_30')
      expect(screenNotice.value).toContain('Выбор источника отменён')

      await controls.startScreen('P720_30')
      expect(screenState.value).toBe('SHARING')
      expect(screenNotice.value).toBeNull()
    })

    it('clears a stale notice when a new stop begins', async () => {
      const screenNotice = ref<string | null>('stale outcome')
      const screenState = ref<ScreenShareState>('SHARING')
      const session = {
        readScreenDiagnostics: vi.fn(), stopScreen: vi.fn().mockResolvedValue(undefined), startScreen: vi.fn(),
      }
      const controls = createScreenControls(session, ref({}), ref(null), ref(null), screenState, ref(unknownScreenDiagnostics()), screenNotice)

      await controls.stopScreen()

      expect(screenState.value).toBe('IDLE')
      expect(screenNotice.value).toBeNull()
    })

    it('never lands a late cancel after the session boundary already reset the state', async () => {
      let rejectStart: ((reason: unknown) => void) | undefined
      const screenNotice = ref<string | null>(null)
      const screenState = ref<ScreenShareState>('IDLE')
      const session = {
        readScreenDiagnostics: vi.fn(), stopScreen: vi.fn(),
        startScreen: vi.fn(() => new Promise<ReturnType<typeof unknownScreenDiagnostics>>((_resolve, reject) => { rejectStart = reject })),
      }
      const controls = createScreenControls(session, ref({}), ref(null), ref(null), screenState, ref(unknownScreenDiagnostics()), screenNotice)

      const starting = controls.startScreen('P720_30')
      screenState.value = 'IDLE'
      rejectStart?.(Object.assign(new Error('dismissed'), { name: 'AbortError' }))
      await starting

      expect(screenState.value).toBe('IDLE')
      expect(screenNotice.value).toBeNull()
    })
  })
})
