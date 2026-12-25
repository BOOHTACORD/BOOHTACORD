import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import VoiceDock from './VoiceDock.vue'
import { createScreenControls } from './screen_controls'
import { screenCaptureSupported, screenCaptureUnavailableMessage } from './screen_capture_support'
import { browserScreenCaptureCapabilities, observedScreenCaptureTracks } from './screen_capture_capabilities'
import { screenFailureMessage } from './screen_feedback'

afterEach(() => vi.unstubAllGlobals())

describe('browser screen capture availability', () => {
  it('keeps unsupported Android screen capture actionable so its explanation can appear on demand', async () => {
    const androidChrome = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/152.0 Mobile Safari/537.36'
    const androidUnavailableMessage = 'В браузере Android нельзя начать трансляцию экрана. Откройте приложение BOOHTACORD.'
    expect(screenCaptureSupported(androidChrome, { getDisplayMedia: vi.fn() })).toBe(false)
    expect(screenCaptureUnavailableMessage(androidChrome)).toBe(androidUnavailableMessage)
    expect(screenFailureMessage(Object.assign(new Error('getDisplayMedia not supported'), { name: 'DeviceUnsupportedError' }), androidChrome)).toBe(androidUnavailableMessage)

    vi.stubGlobal('navigator', { userAgent: androidChrome, mediaDevices: {} })
    const html = await renderToString(createSSRApp(VoiceDock, {
      channel: { id: 'voice', name: 'Voice', kind: 'VOICE', position: 0 }, activeSession: true,
      error: null, activationMode: 'VAD', deafened: false, deafenChanging: false,
      microphoneMuted: true, microphonePermissionDenied: false, state: 'CONNECTED',
    }))
    expect(html).toMatch(/aria-label="Начать демонстрацию экрана"[^>]* data-state="idle"/)
    expect(html).not.toContain('voice-capture-unavailable')
  })

  it('allows browsers that expose display capture outside unsupported mobile Chrome', () => {
    expect(screenCaptureSupported('Mozilla/5.0 (Windows NT 10.0) Chrome/152.0', { getDisplayMedia: vi.fn() })).toBe(true)
    expect(screenCaptureSupported('Mozilla/5.0 (Windows NT 10.0) Chrome/152.0', undefined)).toBe(false)
  })

  // #965 U18 B packet 4: the unsupported-capture delegation follows the reported user agent,
  // so a desktop browser never receives the mobile-app explanation.
  it('routes the desktop unsupported capture failure to the desktop explanation', () => {
    const windowsChrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    expect(screenFailureMessage(Object.assign(new Error('getDisplayMedia not supported'), { name: 'DeviceUnsupportedError' }), windowsChrome))
      .toBe('Этот браузер не поддерживает показ экрана. Используйте браузер на ПК с доступным захватом экрана.')
  })

  it('keeps browser preflight distinct from selected sources and observed tracks', () => {
    expect(browserScreenCaptureCapabilities('Mozilla/5.0 (Windows NT 10.0) Chrome/152.0', { getDisplayMedia: vi.fn() }))
      .toEqual({ viewer: 'available', video: 'available', audio: 'unknown', audioRequested: true, sourceSelected: false })
    expect(observedScreenCaptureTracks({ videoTrack: true, audioTrack: false }))
      .toEqual({ video: 'present', audio: 'absent', sourceSelected: true })
  })

  it('keeps viewer and voice available when Android Chrome cannot start browser capture', () => {
    expect(browserScreenCaptureCapabilities('Mozilla/5.0 (Linux; Android 16) Chrome/152.0', { getDisplayMedia: vi.fn() }))
      .toEqual({ viewer: 'available', video: 'unavailable', audio: 'unknown', audioRequested: false, sourceSelected: false })
  })

  // #965 U18 B packet 6: the Web capture plan always requests audio when capture can start, so
  // the pre-selection mapping carries that request as its own fact; the grant stays unknown until
  // the source is selected and observed through the received tracks. The request is never a grant
  // or a browser-support claim (ADR-018: native capture does not promise system audio).
  it('keeps the requested screen audio distinct from the unknown pre-selection grant', () => {
    const windows = browserScreenCaptureCapabilities('Mozilla/5.0 (Windows NT 10.0) Chrome/152.0', { getDisplayMedia: vi.fn() })
    expect(windows.audioRequested).toBe(true)
    expect(windows.audio).toBe('unknown')
    const blocked = browserScreenCaptureCapabilities('Mozilla/5.0 (Linux; Android 16) Chrome/152.0', { getDisplayMedia: vi.fn() })
    expect(blocked.audioRequested).toBe(false)
    expect(blocked.audio).toBe('unknown')
  })

  it('treats picker cancellation as an idle outcome instead of a capture error', async () => {
    const state = ref<'IDLE' | 'STARTING' | 'SHARING' | 'STOPPING' | 'ERROR'>('IDLE')
    const screenError = ref<string | null>(null)
    const screenNotice = ref<string | null>(null)
    const screenProfile = ref<'P1080_30' | null>(null)
    const session = {
      readScreenDiagnostics: vi.fn(), stopScreen: vi.fn(),
      startScreen: vi.fn().mockRejectedValue(Object.assign(new Error('dismissed'), { name: 'AbortError' })),
    }
    const controls = createScreenControls(session, ref({}), screenError, screenProfile, state, ref({
      audioTrack: 'UNKNOWN', connectionQuality: 'UNKNOWN', measured: null, source: 'UNKNOWN',
    }), screenNotice)

    await controls.startScreen('P1080_30')

    expect(state.value).toBe('IDLE')
    expect(screenError.value).toBeNull()
    expect(screenNotice.value).toContain('Выбор источника отменён')
    expect(screenProfile.value).toBeNull()
  })
})
