// Issue #965 U18 B packet 3 — the member kick presentation mapping is the canonical state
// vocabulary of both Web member kick entry owners (the profile popover MemberPopover.vue and the
// roster feedback RosterKickFeedback.vue), both driven by the same #956 kick owner. These pins
// hold the mapping honest: a settled line stays inside the HTTP contract (a revoked-lease
// response proves logical access revocation only, never a physical disconnect — ADR-005), a zero
// count never reads as "the participant already left", pending never reads as a completed
// disconnect, and the bounded fallback never discloses a raw server error or secret.
import { describe, expect, it } from 'vitest'
import { kickConfirmationMessage, kickFailureFallback, kickPendingMessage, kickRecheckMessage, kickResultMessage } from './member_kick_presentation'

const settled = kickResultMessage({ revoked_leases: 1 })
const zero = kickResultMessage({ revoked_leases: 0 })

describe('member kick settled outcome vocabulary', () => {
  it('reports the confirmed revocation as logical access, inside the HTTP contract', () => {
    expect(settled).toBe('Доступ участника к голосовому каналу отозван.')
    expect(kickResultMessage({ revoked_leases: 3 })).toBe(settled)
  })

  it('never suggests a confirmed physical disconnection from a lease count', () => {
    for (const message of [settled, zero]) {
      expect(message.toLowerCase()).not.toContain('подключ')
      expect(message).not.toMatch(/отключён|отключена|отключили|вышел|вышла|покинул|покинула|пропал/i)
    }
  })

  it('reads a zero count as no active access found, never as a participant who left', () => {
    expect(zero).toBe('Активный доступ участника к голосовому каналу не найден.')
    expect(zero.toLowerCase()).not.toContain('подключ')
  })
})

describe('member kick pending and confirmation vocabulary', () => {
  it('holds pending as an in-flight attempt that never claims completion', () => {
    expect(kickPendingMessage()).toBe('Отключаем участника…')
    expect(kickPendingMessage('Alice')).toBe('Отключаем участника Alice…')
    expect(kickPendingMessage(null)).toBe('Отключаем участника…')
    expect(kickPendingMessage()).not.toMatch(/отозван|отключено|заверш/i)
  })

  it('names the action and the fenced target in the destructive confirmation', () => {
    expect(kickConfirmationMessage()).toBe('Отключить участника от голосового канала?')
    expect(kickConfirmationMessage('member')).toBe('Отключить участника member от голосового канала?')
  })
})

describe('member kick recheck vocabulary', () => {
  it('keeps the roster verdict meanings honest and the snapshot silence an unknown', () => {
    expect(kickRecheckMessage('checking')).toBe('Проверяем состояние голосового канала…')
    expect(kickRecheckMessage('present')).toBe('Участник по-прежнему в голосовом канале.')
    expect(kickRecheckMessage('absent')).toBe('Участник не найден в текущем голосовом канале.')
    expect(kickRecheckMessage('unavailable')).toBe('Не удалось проверить состояние голосового канала.')
  })
})

describe('member kick bounded failure fallback', () => {
  it('carries no raw server text, status code or secret', () => {
    expect(kickFailureFallback).toBe('Не удалось отключить участника.')
    expect(kickFailureFallback).not.toMatch(/\d{3}|error|secret|token/i)
  })
})