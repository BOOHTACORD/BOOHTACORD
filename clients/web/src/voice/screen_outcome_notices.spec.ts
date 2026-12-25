import { describe, expect, it } from 'vitest'

import { unknownScreenDiagnostics } from './screen_diagnostics'
import { screenCancelledNotice, screenDiagnosticMessage, screenFailureMessage, screenStoppedNotice } from './screen_feedback'

const windowsChrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// #965 U18 B packet 5 (packet-4 follow-up): the cancelled picker and the ended browser source are
// ordinary outcomes. They settle on the neutral notice channel — screenError stays null and no
// error styling is applied — while unsupported/denied keep the error channel. Each of the four
// outcomes keeps one distinct canonical line; a calm line never turns into success, never claims
// a state the owner did not observe and never promises an automatic restart.
describe('screen publisher outcome notices', () => {
  it('settles the cancelled selection as one calm canonical line', () => {
    expect(screenCancelledNotice()).toBe('Выбор источника отменён. Откройте демонстрацию снова, когда будете готовы.')
    expect(screenCancelledNotice()).not.toContain('окно, экран или вкладку')
    expect(screenCancelledNotice()).not.toContain('Ошибка')
  })

  it('settles the ended source as finished with an explicit re-select step', () => {
    expect(screenStoppedNotice()).toBe('Источник демонстрации завершён. Выберите его снова, чтобы продолжить показ.')
    expect(screenStoppedNotice()).not.toContain('отменён')
    expect(screenStoppedNotice()).not.toContain('Ошибка')
  })

  it('keeps cancelled, stopped, denied and unsupported distinct', () => {
    const denied = screenFailureMessage(Object.assign(new Error('private denial detail'), { name: 'NotAllowedError' }))
    const unsupported = screenFailureMessage(Object.assign(new Error('not supported'), { name: 'DeviceUnsupportedError' }), windowsChrome)
    expect(new Set([screenCancelledNotice(), screenStoppedNotice(), denied, unsupported]).size).toBe(4)
  })

  // One canonical line per outcome: the notice channel and the error-channel mapping never drift
  // into two wordings for the same reached state.
  it('shares one canonical line between the notice and the error-channel mapping', () => {
    expect(screenCancelledNotice()).toBe(screenFailureMessage(Object.assign(new Error(), { name: 'AbortError' })))
    expect(screenStoppedNotice()).toBe(screenDiagnosticMessage({ ...unknownScreenDiagnostics(), source: 'ENDED' }))
  })

  it('never claims a running demonstration, a disconnect or an automatic restart', () => {
    for (const notice of [screenCancelledNotice(), screenStoppedNotice()]) {
      expect(notice).not.toContain('идёт')
      expect(notice).not.toContain('автоматически')
      expect(notice).not.toContain('голос')
      expect(notice).not.toContain('соединение')
    }
  })
})