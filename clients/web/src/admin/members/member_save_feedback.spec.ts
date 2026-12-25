import { describe, expect, it } from 'vitest'
import { AdminDirectoryError, type AdminAccount } from '../../identity/admin_directory_client'
import { createMemberConflictState } from './conflict_state'
import { applySaveFailure, createMemberSaveFeedback, planSaveFailure, type SaveFailureContext } from './member_save_feedback'

// Issue #956 U15 B packet 2b-save + review correction: the save command's per-account feedback contract.
// The real PATCH contract answers a vanished target with 409 (REVISION_CONFLICT) and never documents a 404,
// so a 404 is an off-contract target-specific denial; 401/403 keep the owner's exact denial strings; 409 keeps
// the server message behind the existing conflict review; 429/503 are definite retryable rejections through the
// shared classifier; a lost response/timeout/other-5xx is an unconfirmed outcome. Review correction: the
// unconfirmed gate is persisted for its origin account even when the origin is gone from the loaded page (it
// surfaces only while the origin is present); every admission captures the immutable attempted
// role/blocked/revision; a resolving read must match that captured attempt — never the mutable draft — and
// only a read initiated after the outcome settled (token at or past the guard stamp) may resolve a gate.

const account: AdminAccount = { account_id: 'a', login: 'member', display_name: 'Участник', role: 'MEMBER', blocked: false, created_at: '2026-10-01T12:00:00Z', updated_at: 'v1' }
const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const CONFIRMED = 'Изменения подтверждены сервером.'
const NOT_APPLIED = 'Изменения не применены. Повторите сохранение, если оно нужно.'

function feedbackFor(draftRole: AdminAccount['role'] = 'ADMINISTRATOR') {
  const conflict = createMemberConflictState()
  conflict.sync([account])
  conflict.drafts.a.role = draftRole
  const feedback = createMemberSaveFeedback({ drafts: conflict.drafts, saved: conflict.saved, rebase: conflict.rebase })
  return { conflict, feedback }
}

// A present-origin unconfirmed outcome: admission captured the attempt, the gate guards the origin and
// the uncertain message is visible.
function gateOrigin(draftRole: AdminAccount['role'] = 'ADMINISTRATOR') {
  const fixture = feedbackFor(draftRole)
  fixture.feedback.begin('a', 'v1')
  fixture.feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
  fixture.feedback.settle('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
  return fixture
}

describe('planSaveFailure', () => {
  it('retires 401 and 403 with the owner denial strings', () => {
    expect(planSaveFailure(new AdminDirectoryError('любое сообщение', 401))).toEqual({ action: 'deny', feedback: { kind: 'error', message: 'Сессия завершена. Войдите снова.' } })
    expect(planSaveFailure(new AdminDirectoryError('любое сообщение', 403))).toEqual({ action: 'deny', feedback: { kind: 'error', message: 'Нет доступа к этому действию.' } })
  })

  it('answers an off-contract 404 with a target-specific denial, never a blind retry', () => {
    expect(planSaveFailure(new AdminDirectoryError('Не удалось выполнить запрос (404).', 404))).toEqual({ action: 'deny', feedback: { kind: 'error', message: 'Участник не найден.' } })
  })

  it('keeps the 409 server message for the existing conflict review', () => {
    expect(planSaveFailure(new AdminDirectoryError('Аккаунт изменён другим администратором. Сравните актуальные данные.', 409))).toEqual({ action: 'conflict', feedback: { kind: 'error', message: 'Аккаунт изменён другим администратором. Сравните актуальные данные.' } })
  })

  it('classifies 429/503 as definite retryable rejections through the shared feedback', () => {
    expect(planSaveFailure(new AdminDirectoryError('Fixture HTTP 503', 503))).toEqual({ action: 'message', feedback: { kind: 'error', message: 'Сервис временно не отвечает. Попробуйте позже.' } })
    expect(planSaveFailure(new AdminDirectoryError('Fixture HTTP 429', 429))).toEqual({ action: 'message', feedback: { kind: 'error', message: 'Слишком много запросов. Подождите немного и повторите попытку.' } })
  })

  it('classifies a lost response, a timeout and other-5xx as unconfirmed outcomes', () => {
    expect(planSaveFailure(new TypeError('Failed to fetch'))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
    expect(planSaveFailure(new AdminDirectoryError('Сервер не ответил', 500))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
    expect(planSaveFailure(new Error('timeout of 30000ms exceeded'))).toEqual({ action: 'gate', feedback: { kind: 'error', message: UNCONFIRMED, uncertain: true } })
  })
})

describe('createMemberSaveFeedback gate resolution', () => {
  it('adopts the server revision and confirms when a fresh read proves the captured attempted state', () => {
    const { conflict, feedback } = gateOrigin()
    feedback.resolve('a', { ...account, role: 'ADMINISTRATOR', updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('ADMINISTRATOR')
    expect(feedback.active.value).toEqual({ kind: 'status', message: CONFIRMED })
  })

  it('keeps the draft and advances only the revision when the fresh read does not prove the attempted state', () => {
    const { conflict, feedback } = gateOrigin()
    feedback.resolve('a', { ...account, blocked: true, updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('ADMINISTRATOR')
    expect(conflict.drafts.a.blocked).toBe(false)
    expect(feedback.active.value).toEqual({ kind: 'status', message: NOT_APPLIED })
  })

  it('never confirms an unapplied mutation from a draft edited after the outcome, and keeps the edited draft', () => {
    const { conflict, feedback } = gateOrigin()
    conflict.drafts.a.role = 'MEMBER'
    feedback.resolve('a', { ...account, role: 'MEMBER', updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('MEMBER')
    expect(feedback.active.value).toEqual({ kind: 'status', message: NOT_APPLIED })
  })

  it('confirms a committed mutation whose draft was edited afterwards and keeps the edited draft', () => {
    const { conflict, feedback } = gateOrigin()
    conflict.drafts.a.role = 'MEMBER'
    feedback.resolve('a', { ...account, role: 'ADMINISTRATOR', updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('MEMBER')
    expect(feedback.active.value).toEqual({ kind: 'status', message: CONFIRMED })
  })

  it('adopts the server record for a post-success gate even when the read moved on, because the 200 confirmed the write', () => {
    const { conflict, feedback } = feedbackFor()
    feedback.guard('a')
    feedback.resolve('a', { ...account, role: 'MEMBER', updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('MEMBER')
    expect(feedback.active.value).toBeNull()
  })

  it('clears a settled rejection on an authoritative read but keeps a success status', () => {
    const { feedback } = feedbackFor()
    feedback.settle('a', { kind: 'error', message: 'Нет доступа к этому действию.' })
    feedback.resolve('a', account, feedback.outcomeGeneration())
    expect(feedback.active.value).toBeNull()
    feedback.settle('a', { kind: 'status', message: 'Права аккаунта member сохранены.' })
    feedback.resolve('a', account, feedback.outcomeGeneration())
    expect(feedback.active.value).toEqual({ kind: 'status', message: 'Права аккаунта member сохранены.' })
  })

  it('keeps per-account records independent while the visible slot follows the last started command', () => {
    const { conflict, feedback } = feedbackFor()
    feedback.begin('a', 'v1')
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.settle('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    feedback.settle('b', { kind: 'status', message: 'Права аккаунта daria сохранены.' })
    expect(feedback.active.value).toEqual({ kind: 'status', message: 'Права аккаунта daria сохранены.' })
    // b's settled success does not resolve a's gated record: only a read that actually returns a does.
    feedback.resolve('a', { ...account, role: 'ADMINISTRATOR', updated_at: 'v2' }, feedback.outcomeGeneration())
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(feedback.active.value).toEqual({ kind: 'status', message: 'Права аккаунта daria сохранены.' })
    // Starting a new command clears the starting account's own record and the visible slot.
    feedback.begin('a', 'v2')
    expect(feedback.active.value).toBeNull()
  })

  it('persists the unconfirmed gate for an absent origin and resolves a returning origin against the captured attempt', async () => {
    const { conflict, feedback } = feedbackFor()
    feedback.begin('a', 'v1')
    const calls: string[] = []
    await applySaveFailure('a', new TypeError('Failed to fetch'), {
      deny: (id) => calls.push(`deny:${id}`),
      capture: (id) => calls.push(`capture:${id}`),
      reload: async () => { calls.push('reload'); return true },
      present: () => false,
      gate: (id, plan) => { calls.push(`gate:${id}`); feedback.guard(id, plan) },
      settle: (id) => calls.push(`settle:${id}`),
    })
    expect(calls).toEqual(['gate:a'])
    expect(feedback.active.value).toBeNull()
    // The origin returns: a fresh authoritative read must compare the captured attempt — not
    // reclassify the gate as a post-success and discard the origin draft.
    expect(feedback.resolve('a', { ...account, role: 'MEMBER', updated_at: 'v2' }, feedback.outcomeGeneration())).toBe(true)
    expect(conflict.baseline.a.updated_at).toBe('v2')
    expect(conflict.drafts.a.role).toBe('ADMINISTRATOR')
    expect(feedback.active.value).toEqual({ kind: 'status', message: NOT_APPLIED })
  })

  it('fences a read started before the settled outcome: a stale token never resolves the gate', () => {
    const { conflict, feedback } = feedbackFor()
    feedback.begin('a', 'v1')
    const staleToken = feedback.outcomeGeneration()
    feedback.guard('a', { kind: 'error', message: UNCONFIRMED, uncertain: true })
    expect(feedback.resolve('a', { ...account, role: 'ADMINISTRATOR', updated_at: 'v2' }, staleToken)).toBe(false)
    expect(conflict.baseline.a.updated_at).toBe('v1')
    expect(feedback.active.value).toBeNull()
    expect(feedback.resolve('a', { ...account, role: 'ADMINISTRATOR', updated_at: 'v2' }, feedback.outcomeGeneration())).toBe(true)
    expect(feedback.active.value).toEqual({ kind: 'status', message: CONFIRMED })
    expect(conflict.baseline.a.updated_at).toBe('v2')
  })
})

describe('applySaveFailure', () => {
  function context(overrides: Partial<SaveFailureContext> = {}) {
    const calls: string[] = []
    const ctx: SaveFailureContext = {
      deny: (id) => calls.push(`deny:${id}`),
      capture: (id) => calls.push(`capture:${id}`),
      reload: async () => { calls.push('reload'); return true },
      present: () => true,
      gate: (id) => calls.push(`gate:${id}`),
      settle: (id, feedback) => calls.push(`settle:${id}:${feedback.kind}:${feedback.uncertain ? 'uncertain' : 'definite'}`),
      ...overrides,
    }
    return { calls, ctx }
  }

  it('denies a session loss and surfaces the owner string while the target is still present', async () => {
    const { calls, ctx } = context()
    await applySaveFailure('a', new AdminDirectoryError('любое сообщение', 403), ctx)
    expect(calls).toEqual(['deny:a', 'settle:a:error:definite'])
  })

  it('captures the conflict, re-reads and then surfaces the server message', async () => {
    const { calls, ctx } = context()
    await applySaveFailure('a', new AdminDirectoryError('Аккаунт изменён другим администратором. Сравните актуальные данные.', 409), ctx)
    expect(calls).toEqual(['capture:a', 'reload', 'settle:a:error:definite'])
  })

  it('gates an unconfirmed outcome even when the target is gone, but surfaces nothing', async () => {
    const { calls, ctx } = context({ present: () => false })
    await applySaveFailure('a', new TypeError('Failed to fetch'), ctx)
    expect(calls).toEqual(['gate:a'])
  })

  it('gates and surfaces the unconfirmed outcome while the target is present', async () => {
    const { calls, ctx } = context()
    await applySaveFailure('a', new TypeError('Failed to fetch'), ctx)
    expect(calls).toEqual(['gate:a', 'settle:a:error:uncertain'])
  })

  it('settles a definite 503 rejection without gating or re-reading', async () => {
    const { calls, ctx } = context()
    await applySaveFailure('a', new AdminDirectoryError('Fixture HTTP 503', 503), ctx)
    expect(calls).toEqual(['settle:a:error:definite'])
  })
})