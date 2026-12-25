import { ScreenPublisherOperationError } from './screen_publisher/adapter'
import { describe, expect, it } from 'vitest'

import { unknownScreenDiagnostics, type ScreenDiagnostics } from './screen_diagnostics'
import { screenDiagnosticMessage, screenFailureMessage } from './screen_feedback'

describe('screen feedback', () => {
  it.each([
    ['AbortError', 'Выбор источника отменён'],
    ['NotAllowedError', 'Браузер запретил захват экрана'],
    ['NotReadableError', 'Источник недоступен для захвата'],
  ])('keeps %s distinct', (name, message) => {
    expect(screenFailureMessage(Object.assign(new Error(), { name }))).toContain(message)
  })
})

// The real publisher wraps browser failures; preserve actionable feedback at that boundary.
describe('wrapped publisher permission feedback', () => {
  it('retains the browser denial instead of replacing it with an unknown failure', () => {
    const cause = new ScreenPublisherOperationError('failure', 'synthetic operation', undefined, Object.assign(new Error('synthetic private text'), { name: 'NotAllowedError' }))
    expect(screenFailureMessage(cause)).toContain('Браузер запретил захват экрана')
    expect(screenFailureMessage(cause)).not.toContain('synthetic private text')
  })
})

// #965 U18 B packet 4: the canonical start/capture outcome vocabulary. Each state names the
// object, the reached state and the allowed next step; none leaks raw browser text, SFU frames,
// picker internals or secrets, and none turns pending/unknown into success.
const androidChrome = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/152.0 Mobile Safari/537.36'
const windowsChrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const windowsFirefox = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'

describe('screen start and capture outcome vocabulary', () => {
  it('keeps the unsupported mobile and desktop explanations distinct', () => {
    const unsupported = Object.assign(new Error('getDisplayMedia not supported'), { name: 'DeviceUnsupportedError' })
    expect(screenFailureMessage(unsupported, androidChrome)).toContain('Откройте приложение BOOHTACORD')
    const desktop = screenFailureMessage(unsupported, windowsChrome)
    expect(desktop).toContain('не поддерживает показ экрана')
    expect(desktop).not.toContain('BOOHTACORD')
  })

  it('refuses the capture denial with browser-agnostic site settings advice on every browser', () => {
    for (const userAgent of [windowsChrome, windowsFirefox, androidChrome]) {
      const message = screenFailureMessage(Object.assign(new Error('private denial detail'), { name: 'NotAllowedError' }), userAgent)
      expect(message).toContain('Браузер запретил захват экрана')
      expect(message).toContain('настройках сайта')
      expect(message).not.toContain('Chrome')
      expect(message).not.toContain('private denial detail')
    }
  })

  it('treats the cancelled selection as a distinct outcome without picker wording', () => {
    const message = screenFailureMessage(Object.assign(new Error(), { name: 'AbortError' }))
    expect(message).toContain('Выбор источника отменён')
    expect(message).not.toContain('окно, экран или вкладку')
    expect(message).toContain('Откройте демонстрацию снова')
  })

  it('reports the ended source as finished with an explicit re-select step', () => {
    const message = screenDiagnosticMessage({ ...unknownScreenDiagnostics(), source: 'ENDED' })
    expect(message).toContain('завершён')
    expect(message).toContain('Выберите его снова')
  })

  it('keeps an unexplained failure honest without claiming the demonstration state', () => {
    const message = screenFailureMessage(new Error('socket closed abruptly'))
    expect(message).toContain('Не удалось завершить действие с демонстрацией')
    expect(message).not.toContain('Демонстрация не начата')
    expect(message).not.toContain('socket closed abruptly')
    expect(message).toContain('Повторите действие')
  })

  it('names the unreadable source and its allowed actions', () => {
    const message = screenFailureMessage(Object.assign(new Error(), { name: 'NotReadableError' }))
    expect(message).toContain('Источник недоступен для захвата')
    expect(message).toContain('выберите другой источник')
  })

  it('reports the absent audio track as an observed fact without picker wording', () => {
    const message = screenDiagnosticMessage({ ...unknownScreenDiagnostics(), source: 'ACTIVE', audioTrack: 'ABSENT' })
    expect(message).toContain('без аудиодорожки')
    expect(message).toContain('источник не передал звук')
    expect(message).not.toContain('picker')
    expect(message).toContain('Голос')
  })

  it('keeps a confirmed start free of fabricated failure lines', () => {
    const confirmed: ScreenDiagnostics = { source: 'ACTIVE', audioTrack: 'PRESENT', connectionQuality: 'GOOD', measured: { width: 1920, height: 1080, framesPerSecond: 30 } }
    expect(screenDiagnosticMessage(confirmed)).toBeNull()
  })

  // The sender panel owns the unknown presentation («Состояние источника неизвестно.»); the
  // alert line stays silent so a measurement-readability race after a confirmed start never
  // alarms, and an unknown track is never reported as an observed absence.
  it('never turns an unknown track or an unconfirmed source into absence or failure', () => {
    expect(screenDiagnosticMessage({ ...unknownScreenDiagnostics(), source: 'ACTIVE' })).toBeNull()
    expect(screenDiagnosticMessage(unknownScreenDiagnostics())).toBeNull()
  })
})
