import { describe, expect, it } from 'vitest'
import { AdminDirectoryError } from '../../identity/admin_directory_client'
import { applyResetFailure, createMemberResetFeedback, planResetFailure, type ResetFailureContext } from './member_reset_feedback'

// Issue #956 U15 B packet 2b-reset: the reset command's per-account feedback contract. The endpoint
// discloses the URL once and documents no read-back, no 404 and no 409 (a vanished account answers 500,
// 401/403 originate from the session middleware), so: 401/403 keep the owner's exact denial strings; a
// received 409 keeps the server message as the server truth; 429/503 are definite retryable rejections;
// a lost response/timeout/other-5xx is an unconfirmed outcome persisted as a per-account gate that no
// directory read can resolve — the only recovery is the explicit confirmation in the feedback slot, and
// a fresh admitted attempt supersedes the gate (the server never rotates prior links, so a new creation
// issues an additional independent link and the uncertain one may stay valid until used or expiry).

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Ссылка могла быть создана и может оставаться действующей, но проверить это невозможно. Новое действие создаст ещё одну независимую ссылку, не отменяя прежнюю.'

describe('planResetFailure', () => {
  it('retires 401 and 403 with the owner denial strings', () => {
    expect(planResetFailure(new AdminDirectoryError('любое сообщение', 401))).toEqual({ action: 'deny', feedback: { kind: 'error', message: 'Сессия завершена. Войдите снова.' } })
    expect(planResetFailure(new AdminDirectoryError('любое сообщение', 403))).toEqual({ action: 'deny', feedback: { kind: 'error', message: 'Нет доступа к этому действию.' } })
  })

  it('keeps the server message of a received 409 as the server truth', () => {
    expect(planResetFailure(new AdminDirectoryError('Не удалось создать ссылку сброса', 409))).toEqual({ action: 'message', feedback: { kind: 'error', message: 'Не удалось создать ссылку сброса' } })
  })

  it('classifies 429/503 as definite retryable rejections through the shared feedback', () => {
    expect(planResetFailure(new AdminDirectoryError('Fixture HTTP 503', 503))).toEqual({ action: 'message', feedback: { kind: 'error', message: 'Сервис временно не отвечает. Попробуйте позже.' } })
    expect(planResetFailure(new AdminDirectoryError('Fixture HTTP 429', 429))).toEqual({ action: 'message', feedback: { kind: 'error', message: 'Слишком много запросов. Подождите немного и повторите попытку.' } })
  })

  it('classifies a lost response, a timeout and other-5xx as unconfirmed outcomes', () => {
    expect(planResetFailure(new TypeError('Failed to fetch'))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
    expect(planResetFailure(new AdminDirectoryError('Сервер не ответил', 500))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
    expect(planResetFailure(new Error('timeout of 30000ms exceeded'))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
  })
})

describe('createMemberResetFeedback', () => {
  it('keeps per-account records independent; a guarded origin re-surfaces through a read that returns it', () => {
    const feedback = createMemberResetFeedback()
    feedback.begin('a')
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.settle('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.settle('b', { kind: 'status', message: 'Готово.' })
    expect(feedback.active.value).toEqual({ kind: 'status', message: 'Готово.' })
    // A directory read returning the guarded origin re-surfaces its persisted uncertainty (and its
    // recovery control) instead of leaving the blocked row unexplained; b's record is never erased.
    feedback.remember('a')
    expect(feedback.active.value).toEqual({ kind: 'error', message: UNCONFIRMED, uncertain: true })
    expect(feedback.blocked('a')).toBe(true)
    feedback.begin('a')
    expect(feedback.blocked('a')).toBe(false)
    expect(feedback.active.value).toBeNull()
  })

  it('persists the unconfirmed gate for an absent origin, re-surfaces it for a returning origin and never resolves it by a read', () => {
    const feedback = createMemberResetFeedback()
    feedback.begin('a')
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    expect(feedback.blocked('a')).toBe(true)
    expect(feedback.active.value).toBeNull()
    feedback.remember('a')
    expect(feedback.active.value).toEqual({ kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.remember('a')
    expect(feedback.blocked('a')).toBe(true)
    expect(feedback.active.value).toEqual({ kind: 'error', message: UNCONFIRMED, uncertain: true })
  })

  it('clears the gate only through a fresh admitted attempt: begin supersedes it', () => {
    const feedback = createMemberResetFeedback()
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    expect(feedback.blocked('a')).toBe(true)
    feedback.begin('a')
    expect(feedback.blocked('a')).toBe(false)
    expect(feedback.active.value).toBeNull()
  })

  it('exposes the last settled account for the message slot', () => {
    const feedback = createMemberResetFeedback()
    feedback.settle('a', { kind: 'error', message: 'Нет доступа к этому действию.' })
    feedback.settle('b', { kind: 'error', message: 'Слишком много запросов. Подождите немного и повторите попытку.' })
    expect(feedback.activeID.value).toBe('b')
    expect(feedback.active.value).toEqual({ kind: 'error', message: 'Слишком много запросов. Подождите немного и повторите попытку.' })
  })

  it('exposes every gated account as its own warned target so either can reach its own recovery', () => {
    const feedback = createMemberResetFeedback()
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.guard('b', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    expect(feedback.warnedIDs.value).toEqual(['a', 'b'])
    // A fresh admitted attempt supersedes only its own origin's gate; the other target stays warned.
    feedback.begin('a')
    expect(feedback.warnedIDs.value).toEqual(['b'])
    expect(feedback.blocked('a')).toBe(false)
    expect(feedback.blocked('b')).toBe(true)
    // A directory read re-surfaces a gate but never clears a warned target.
    feedback.remember('b')
    expect(feedback.warnedIDs.value).toEqual(['b'])
  })
})

describe('applyResetFailure', () => {
  function context(overrides: Partial<ResetFailureContext> = {}) {
    const calls: string[] = []
    const ctx: ResetFailureContext = {
      deny: (id) => calls.push(`deny:${id}`),
      clear: (id) => calls.push(`clear:${id}`),
      present: () => true,
      gate: (id, feedback) => calls.push(`gate:${id}:${feedback.uncertain ? 'uncertain' : 'definite'}`),
      settle: (id, feedback) => calls.push(`settle:a:${feedback.uncertain ? 'uncertain' : 'definite'}`),
      ...overrides,
    }
    return { calls, ctx }
  }

  it('denies a session loss and retires the command while the target is still present', async () => {
    const { calls, ctx } = context()
    await applyResetFailure('a', new AdminDirectoryError('любое сообщение', 403), ctx)
    expect(calls).toEqual(['deny:a', 'clear:a', 'settle:a:definite'])
  })

  it('settles a definite 503 rejection without gating or re-reading', async () => {
    const { calls, ctx } = context()
    await applyResetFailure('a', new AdminDirectoryError('Fixture HTTP 503', 503), ctx)
    expect(calls).toEqual(['clear:a', 'settle:a:definite'])
  })

  it('gates an unconfirmed outcome even when the target is gone, but surfaces nothing', async () => {
    const { calls, ctx } = context({ present: () => false })
    await applyResetFailure('a', new TypeError('Failed to fetch'), ctx)
    expect(calls).toEqual(['gate:a:uncertain'])
  })

  it('gates and surfaces the unconfirmed outcome while the target is present', async () => {
    const { calls, ctx } = context()
    await applyResetFailure('a', new TypeError('Failed to fetch'), ctx)
    expect(calls).toEqual(['gate:a:uncertain', 'settle:a:uncertain'])
  })
})