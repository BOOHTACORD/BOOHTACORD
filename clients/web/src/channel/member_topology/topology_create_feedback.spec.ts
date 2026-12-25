import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createTopologyCreateFeedback, type CreateAttempt, type TopologyCreateFeedbackDeps } from './topology_create_feedback'
import { TopologyMutationError, type MutationRequest } from './member_topology_client'

// Issue #956 U15 B packet 3a: the member topology create command's attempt/gate contract. The real
// backend persists each create under a (actor_id, client_request_id) receipt in the same transaction
// as the resource (topology_command/postgres: Find under the topology lock, CheckExisting replays the
// original receipt for the same intent hash, 409 IDEMPOTENCY_KEY_REUSED for a different one) and
// GET /api/v1/topology-commands/{clientRequestID} returns the actor's own receipt (404
// COMMAND_NOT_FOUND when none exists). Therefore: the admitted attempt (actor/intent/nonce) is the
// immutable unit a retry re-issues; a lost response gates only its own actor+intent; a receipt read
// proving the command resolves the gate, while a missing receipt never proves non-execution (the
// transaction may still be in flight) and keeps the gate; the explicit same-command replay is safe
// because the receipt+resource commit atomically under the topology lock.

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const ACCEPTED = 'Изменение принято. Обновляем каналы.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'
const receipt = (nonce: string) => JSON.stringify({ client_request_id: nonce, topology_revision: 5, result: { client_request_id: nonce, operation: 'CATEGORY_CREATE', resource_id: 'category-9', resource_type: 'CATEGORY', state: 'ACTIVE', topology_revision: 5 } })

interface Harness {
  deps: TopologyCreateFeedbackDeps
  feedback: ReturnType<typeof createTopologyCreateFeedback>
  calls: Array<{ url: string; init: RequestInit }>
}

function harness(handler?: (url: string, init: RequestInit) => Promise<Response> | Response): Harness {
  const calls: Array<{ url: string; init: RequestInit }> = []
  let nonces = 0
  const request: MutationRequest = async (url, init) => {
    calls.push({ url, init })
    return handler ? handler(url, init) : new Response(receipt('x'), { status: 201 })
  }
  const deps: TopologyCreateFeedbackDeps = { changed: vi.fn(), done: vi.fn(), refreshPermissions: vi.fn(), newNonce: () => `nonce-${++nonces}` }
  return { deps, feedback: createTopologyCreateFeedback(deps, request), calls }
}

const bodyOf = (call: { init: RequestInit }) => JSON.parse(call.init.body as string) as Record<string, unknown>

describe('admission', () => {
  it('captures an immutable attempt and keeps one nonce per actor+intent', () => {
    const { feedback } = harness()
    const first = feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    expect(first).toEqual({ accountId: 'acct-a', kind: 'CATEGORY', categoryId: '', name: 'Раздел', nonce: 'nonce-1' })
    expect(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел').nonce, 'the same intent re-issues the same command').toBe('nonce-1')
    expect(feedback.admit('acct-a', 'TEXT', 'cat-1', 'Канал').nonce, 'a different intent is a new command').toBe('nonce-2')
    expect(feedback.admit('acct-b', 'CATEGORY', '', 'Раздел').nonce, 'another actor never shares a command').toBe('nonce-3')
  })

  it('sends only the admitted immutable attempt fields', async () => {
    const { feedback, calls } = harness()
    const admitted = feedback.admit('acct-a', 'TEXT', 'cat-1', 'Канал')
    await feedback.run(admitted)
    expect(calls[0]!.url).toContain('/categories/cat-1/channels')
    expect(bodyOf(calls[0]!)).toEqual({ name: 'Канал', kind: 'TEXT', client_request_id: admitted.nonce })
    const category = feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    await feedback.run(category)
    expect(calls[1]!.url).toContain('/categories')
    expect(bodyOf(calls[1]!)).toEqual({ name: 'Раздел', client_request_id: category.nonce })
  })
})

describe('confirmed outcomes', () => {
  it('presents the accepted status and refreshes exactly once', async () => {
    const { deps, feedback } = harness()
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    expect(deps.done).toHaveBeenCalledWith(ACCEPTED)
    expect(deps.changed).toHaveBeenCalledTimes(1)
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
  })

  it('discards a late success after the context moved', async () => {
    let release!: (response: Response) => void
    const held = new Promise<Response>(resolve => { release = resolve })
    const { deps, feedback } = harness(() => held)
    const pending = feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    feedback.bump()
    release(new Response(receipt('nonce-1'), { status: 201 }))
    await pending
    expect(deps.done).not.toHaveBeenCalled()
    expect(deps.changed).not.toHaveBeenCalled()
  })
})

describe('unconfirmed outcomes', () => {
  it('gates only its own actor and intent with the unconfirmed message', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TypeError('Failed to fetch')))
    const admitted = feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    await feedback.run(admitted)
    // Packet 3a review: a fresh gate never permits the deliberate replay before the verified check.
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: false })
    expect(feedback.gateFor('acct-b', 'CATEGORY', '', 'Раздел')).toBeUndefined()
    expect(feedback.error.value).toBe(UNCONFIRMED)
    expect(deps.done).not.toHaveBeenCalled()
  })

  it('keeps a late lost response guarding its origin without presenting it', async () => {
    let rejectHeld!: (reason: unknown) => void
    const held = new Promise<Response>((_resolve, reject) => { rejectHeld = reject })
    const { deps, feedback } = harness(() => held)
    const admitted = feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    const pending = feedback.run(admitted)
    feedback.bump()
    rejectHeld(new TypeError('Failed to fetch'))
    await pending
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: false })
    expect(feedback.error.value, 'a late outcome never presents into the moved context').toBe('')
    expect(deps.done).not.toHaveBeenCalled()
  })

  it('keeps independent gates for two intents', async () => {
    let fail = true
    const { feedback } = harness(() => fail ? Promise.reject(new TypeError('Failed to fetch')) : new Response(receipt('x'), { status: 201 }))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    fail = false
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Другой'))
    fail = true
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Третий'))
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')?.message).toBe(UNCONFIRMED)
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Третий')?.message).toBe(UNCONFIRMED)
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Другой')).toBeUndefined()
  })

  it('never gates or presents after disposal', async () => {
    let rejectHeld!: (reason: unknown) => void
    const held = new Promise<Response>((_resolve, reject) => { rejectHeld = reject })
    const scope = effectScope()
    const inner = scope.run(() => harness(() => held))!
    const pending = inner.feedback.run(inner.feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    scope.stop()
    rejectHeld(new TypeError('Failed to fetch'))
    await pending
    expect(inner.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
    expect(inner.feedback.error.value).toBe('')
    expect(inner.deps.done).not.toHaveBeenCalled()
  })
})

describe('definite rejections', () => {
  it('refreshes real permissions on 403 without a gate', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TopologyMutationError('Нет права', 403, 'FORBIDDEN')))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    expect(feedback.error.value).toBe('Нет доступа к этому действию.')
    expect(deps.refreshPermissions).toHaveBeenCalledTimes(1)
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
  })

  it('keeps the shared 409 message and signals the authoritative readback', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TopologyMutationError('Идентификатор уже использован', 409, 'IDEMPOTENCY_KEY_REUSED')))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    expect(feedback.error.value).toBe('Данные изменились. Обновите их перед повтором.')
    expect(deps.changed).toHaveBeenCalledTimes(1)
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
  })

  it('keeps 429/503 as definite rejections that retain the same-command nonce', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Fixture HTTP 503', 503, 'UNAVAILABLE')))
    const admitted = feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    await feedback.run(admitted)
    expect(feedback.error.value).toBe('Сервис временно не отвечает. Попробуйте позже.')
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
    expect(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел').nonce, 'the deliberate retry re-issues the same command').toBe(admitted.nonce)
  })

  it('follows the 401 session path without a gate', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Нет сессии', 401, 'UNAUTHORIZED')))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    expect(feedback.error.value).toBe('Сессия завершена. Войдите снова.')
    expect(feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
  })
})

describe('receipt readback and replay', () => {
  async function gated(harnessFn: Harness): Promise<CreateAttempt> {
    const admitted = harnessFn.feedback.admit('acct-a', 'CATEGORY', '', 'Раздел')
    await harnessFn.feedback.run(admitted)
    return admitted
  }

  it('resolves the gate with confirmation when the actor receipt proves the command', async () => {
    const fixture = harness((_url, init) => init.method === 'GET' ? new Response(receipt('fixed'), { status: 200 }) : Promise.reject(new TypeError('Failed to fetch')))
    await gated(fixture)
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')?.message).toBe(UNCONFIRMED)
    await fixture.feedback.check(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')!.attempt)
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
    expect(fixture.deps.done).toHaveBeenCalledWith(CONFIRMED)
    expect(fixture.deps.changed).toHaveBeenCalledTimes(1)
  })

  it('keeps the gate when the receipt is missing because absence never proves non-execution', async () => {
    const fixture = harness((_url, init) => init.method === 'GET' ? new Response('', { status: 404 }) : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    await fixture.feedback.check(admitted)
    // Packet 3a review: the completed missing-receipt read is the only thing that unlocks the replay.
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: true })
    expect(fixture.feedback.error.value).toBe(NOT_PROVEN)
    expect(fixture.deps.done).not.toHaveBeenCalled()
    expect(fixture.deps.changed).not.toHaveBeenCalled()
  })

  it('resolves a late proving receipt read for the origin without presenting it', async () => {
    let releaseGet!: (response: Response) => void
    const heldGet = new Promise<Response>(resolve => { releaseGet = resolve })
    const fixture = harness((_url, init) => init.method === 'GET' ? heldGet : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    const checking = fixture.feedback.check(admitted)
    fixture.feedback.bump()
    releaseGet(new Response(receipt(admitted.nonce), { status: 200 }))
    await checking
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
    expect(fixture.deps.done).not.toHaveBeenCalled()
    expect(fixture.deps.changed).not.toHaveBeenCalled()
  })

  it('keeps the gate and reports the failure when the check itself fails', async () => {
    const fixture = harness((_url, init) => init.method === 'GET'
      ? Promise.reject(new TopologyMutationError('Сбой', 500, 'INTERNAL'))
      : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')?.message).toBe(UNCONFIRMED)
    expect(fixture.feedback.error.value).toBe('Сервис временно не отвечает. Попробуйте позже.')
  })

  it('confirms the explicit same-command replay and re-issues the identical nonce', async () => {
    const posts: Array<Record<string, unknown>> = []
    const fixture = harness((_url, init) => {
      if (init.method === 'GET') return new Response('', { status: 404 })
      posts.push(bodyOf({ init }))
      return posts.length === 1 ? Promise.reject(new TypeError('Failed to fetch')) : new Response(receipt('fixed'), { status: 201 })
    })
    const admitted = await gated(fixture)
    // Packet 3a review: the deliberate replay is refused before the verified missing-receipt check —
    // no request at all is issued, so a synthetic activation can never race ahead of the exact GET.
    await fixture.feedback.replay(admitted)
    expect(fixture.calls, 'a replay before the verified check is refused without any request').toHaveLength(1)
    expect(posts).toHaveLength(1)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')?.replayPermitted, 'the verified missing receipt unlocks the deliberate replay').toBe(true)
    await fixture.feedback.replay(admitted)
    expect(posts[1], 'the replay re-issues the identical command').toEqual({ name: 'Раздел', client_request_id: admitted.nonce })
    expect(fixture.deps.done).toHaveBeenCalledWith(CONFIRMED)
    expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')).toBeUndefined()
  })

  it('keeps the replay locked after a failed or unauthorized check', async () => {
    for (const status of [500, 403]) {
      const fixture = harness((_url, init) => init.method === 'GET'
        ? Promise.reject(new TopologyMutationError('Сбой', status, 'CHECK_FAILED'))
        : Promise.reject(new TypeError('Failed to fetch')))
      const admitted = await gated(fixture)
      await fixture.feedback.check(admitted)
      expect(fixture.feedback.gateFor('acct-a', 'CATEGORY', '', 'Раздел')?.replayPermitted, `a ${status} check never unlocks the replay`).toBe(false)
      const before = fixture.calls.length
      await fixture.feedback.replay(admitted)
      expect(fixture.calls, 'after a failed or unauthorized check only the retry-check option remains').toHaveLength(before)
    }
  })
})

describe('dispatch fence', () => {
  it('fences the captured generation against bumps and disposal', () => {
    const scope = effectScope()
    const inner = scope.run(() => harness())!
    const bumped = inner.feedback.fence()
    inner.feedback.bump()
    expect(bumped(), 'a bump fences the captured epoch').toBe(false)
    const current = inner.feedback.fence()
    expect(current()).toBe(true)
    scope.stop()
    expect(current(), 'disposal fences the captured epoch').toBe(false)
  })

  it('matches an attempt against the live actor and intent', () => {
    const { feedback } = harness()
    const attempt = feedback.admit('acct-a', 'TEXT', 'cat-1', 'Канал')
    expect(feedback.sameIntent(attempt, 'acct-a', 'TEXT', 'cat-1', 'Канал')).toBe(true)
    expect(feedback.sameIntent(attempt, 'acct-b', 'TEXT', 'cat-1', 'Канал'), 'another actor never matches').toBe(false)
    expect(feedback.sameIntent(attempt, 'acct-a', 'VOICE', 'cat-1', 'Канал')).toBe(false)
    expect(feedback.sameIntent(attempt, 'acct-a', 'TEXT', 'cat-2', 'Канал')).toBe(false)
    expect(feedback.sameIntent(attempt, 'acct-a', 'TEXT', 'cat-1', 'Другой')).toBe(false)
  })
})

describe('presentation', () => {
  it('clears the dialog feedback on a context bump', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Fixture HTTP 503', 503, 'UNAVAILABLE')))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', '', 'Раздел'))
    expect(feedback.error.value).not.toBe('')
    feedback.bump()
    expect(feedback.error.value).toBe('')
  })
})