import { describe, expect, it } from 'vitest'

import { closureFailureMessage, closureStatusLine, closureSummary, type ClosureInspection } from './outcome'

const inspection = (over: Partial<ClosureInspection> = {}): ClosureInspection => ({
  phase: 'revoke_pending', admissionClosed: true, pendingRevocations: 1, roomEmpty: null,
  checkedAt: '2026-12-25T00:00:00.000Z', ...over,
})

// Issue #965 U18 B packet 1: the shared vocabulary maps every measured closure state and every
// failed check onto one honest user meaning. Pending and unknown never become success, stale prior
// evidence is named as previous, and no denial invites a blind retry.
describe('voice closure state vocabulary', () => {
  it('names the object, the achieved state and the limit of the promise per measured phase', () => {
    expect(closureSummary(inspection({ phase: 'open', admissionClosed: false, pendingRevocations: 0 })))
      .toBe('Вход в голосовую комнату открыт. Комната не закрывается.')
    expect(closureSummary(inspection()))
      .toBe('Вход в голосовую комнату закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.')
    expect(closureSummary(inspection({ phase: 'room_empty', pendingRevocations: 0, roomEmpty: true })))
      .toBe('Комната пуста по данным сервера. Окончательное удаление ещё не подтверждено.')
    expect(closureSummary(inspection({ phase: 'finalized', pendingRevocations: 0, roomEmpty: true })))
      .toBe('Завершение закрытия голосовой комнаты подтверждено сервером.')
  })

  it('keeps busy, stale, unknown and measured states apart without a silent success', () => {
    expect(closureStatusLine(false, null, null)).toBe('')
    expect(closureStatusLine(true, null, null)).toBe('Проверяем состояние закрытия голосовой комнаты…')
    expect(closureStatusLine(true, inspection(), null)).toBe('Обновляем проверку; показан предыдущий результат.')
    expect(closureStatusLine(false, null, 'unavailable')).toBe('Не удалось проверить, завершено ли отключение.')
    expect(closureStatusLine(false, inspection(), 'denied'))
      .toBe('Не удалось проверить, завершено ли отключение. Показан предыдущий результат.')
    expect(closureStatusLine(false, inspection(), null)).toBe(closureSummary(inspection()))
  })

  it('gives one honest failure meaning and keeps the reserved unknown core for a service failure', () => {
    expect(closureFailureMessage('unavailable'))
      .toContain('Состояние закрытия недоступно. Завершение не подтверждено.')
    expect(closureFailureMessage('denied')).toBe('Нет доступа к проверке состояния закрытия. Завершение не подтверждено.')
    expect(closureFailureMessage('unreachable')).toContain('Нет соединения с сервером')
    expect(closureFailureMessage('timeout')).toContain('Сервер не ответил вовремя')
    expect(closureFailureMessage('cancelled')).toBe('Проверка состояния закрытия отменена.')
    expect(closureFailureMessage('unconfirmed')).toBe('Сервер не подтвердил состояние закрытия.')
    expect(closureFailureMessage('denied')).not.toMatch(/повторите/i)
  })
})