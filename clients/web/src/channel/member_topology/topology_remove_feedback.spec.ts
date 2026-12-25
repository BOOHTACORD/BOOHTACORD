import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createTopologyRemoveFeedback, removePrompt, type TopologyRemoveFeedbackDeps } from './topology_remove_feedback'
import { TopologyMutationError, type MutationRequest } from './member_topology_client'

// Issue #956 U15 B packet 3b: the member topology destructive family (empty category delete, text
// archive, voice close) shares one attempt/gate contract. The real backend commits each command's
// topology_command receipt in the same transaction as the resource under the topology lock
// (delete_empty_category/archive_text_channel/close_voice_admission postgres repositories: Find under the
// lock, CheckExisting replays the original receipt for the same intent hash, 409 IDEMPOTENCY_KEY_REUSED
// otherwise), GET /api/v1/topology-commands/{clientRequestID} returns the actor's own receipt (404
// COMMAND_NOT_FOUND when none exists) and the OpenAPI documents no 404 for the mutations themselves (a
// vanished target answers 409). Therefore: the admitted attempt (actor/target/nonce) is the immutable unit
// a deliberate retry re-issues; a lost response is an explicitly unconfirmed outcome gating only its own
// account+target; the proving receipt read must match actor/nonce/target; a missing receipt never proves
// non-execution; the same-nonce replay is safe because receipt+resource commit is atomic; and the voice
// success stays within the 202 CLOSING contract (no physical SFU disconnect promise).

const UNCONFIRMED = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
const CONFIRMED = 'Изменение подтверждено сервером.'
const NOT_PROVEN = 'Результат команды сервером не подтверждён. Повторите проверку или явно повторите ту же команду — сервер выполнит её ровно один раз.'
const DONE = 'Изменение выполнено.'
const VOICE_DONE = 'Закрытие голосового канала принято.'
const receipt = (nonce: string, resourceType = 'TEXT_CHANNEL', resourceId = 'channel-9') => JSON.stringify({ client_request_id: nonce, topology_revision: 5, result: { resource_type: resourceType, resource_id: resourceId, state: 'ACTIVE' } })
// A proving receipt must echo the attempt's own nonce, so the fixture reads it from the request URL.
const nonceFromUrl = (url: string): string => url.split('/').pop()!

interface Harness {
  deps: TopologyRemoveFeedbackDeps
  feedback: ReturnType<typeof createTopologyRemoveFeedback>
  calls: Array<{ url: string; init: RequestInit }>
}

function harness(handler?: (url: string, init: RequestInit) => Promise<Response> | Response): Harness {
  const calls: Array<{ url: string; init: RequestInit }> = []
  let nonces = 0
  const request: MutationRequest = async (url, init) => {
    calls.push({ url, init })
    return handler ? handler(url, init) : new Response(receipt('x'), { status: 200 })
  }
  const deps: TopologyRemoveFeedbackDeps = { changed: vi.fn(), done: vi.fn(), refreshPermissions: vi.fn(), newNonce: () => `nonce-${++nonces}` }
  return { deps, feedback: createTopologyRemoveFeedback(deps, request), calls }
}

const bodyOf = (call: { init: RequestInit }) => JSON.parse(call.init.body as string) as Record<string, unknown>

describe('admission', () => {
  it('captures an immutable attempt and keeps one nonce per actor+target', () => {
    const { feedback } = harness()
    const first = feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел')
    expect(first).toEqual({ accountId: 'acct-a', kind: 'CATEGORY', targetId: 'cat-1', targetName: 'Раздел', nonce: 'nonce-1' })
    expect(feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел').nonce, 'the same actor+target re-issues the same command').toBe('nonce-1')
    expect(feedback.admit('acct-a', 'CATEGORY', 'cat-2', 'Другой').nonce, 'a different target is a new command').toBe('nonce-2')
    expect(feedback.admit('acct-a', 'TEXT', 'cat-1', 'Раздел').nonce, 'a different kind is a new command').toBe('nonce-3')
    expect(feedback.admit('acct-b', 'CATEGORY', 'cat-1', 'Раздел').nonce, 'another actor never shares a command').toBe('nonce-4')
  })

  it('dispatches each kind with the admitted nonce and the confirmed revision', async () => {
    const { feedback, calls } = harness()
    const category = feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел')
    await feedback.run(category, 7)
    expect(calls[0]!.url).toContain('/categories/cat-1')
    expect(calls[0]!.init.method).toBe('DELETE')
    expect(bodyOf(calls[0]!)).toEqual({ expected_revision: 7, confirm_delete: true, client_request_id: category.nonce })
    const text = feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал')
    await feedback.run(text, 8)
    expect(calls[1]!.url).toContain('/channels/chan-1')
    expect(calls[1]!.init.method).toBe('DELETE')
    expect(bodyOf(calls[1]!)).toEqual({ expected_revision: 8, confirm_archive: true, client_request_id: text.nonce })
    const voice = feedback.admit('acct-a', 'VOICE', 'voice-1', 'Голос')
    await feedback.run(voice, 9)
    expect(calls[2]!.url).toContain('/voice-channels/voice-1/close-admission')
    expect(calls[2]!.init.method).toBe('POST')
    expect(bodyOf(calls[2]!)).toEqual({ expected_revision: 9, confirm_close: true, client_request_id: voice.nonce })
  })
})

describe('confirmed outcomes', () => {
  it('presents the kind success status and refreshes exactly once', async () => {
    const { deps, feedback } = harness()
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел'), 7)
    expect(deps.done).toHaveBeenCalledWith(DONE)
    expect(deps.changed).toHaveBeenCalledTimes(1)
    const voice = harness()
    await voice.feedback.run(voice.feedback.admit('acct-a', 'VOICE', 'voice-1', 'Голос'), 7)
    // The 202 CLOSING acceptance is the success status; it never promises a physical disconnect.
    expect(voice.deps.done).toHaveBeenCalledWith(VOICE_DONE)
  })

  it('discards a late success after the context moved', async () => {
    let release!: (response: Response) => void
    const held = new Promise<Response>(resolve => { release = resolve })
    const { deps, feedback } = harness(() => held)
    const pending = feedback.run(feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел'), 7)
    feedback.bump()
    release(new Response(receipt('nonce-1', 'CATEGORY', 'cat-1'), { status: 200 }))
    await pending
    expect(deps.done).not.toHaveBeenCalled()
    expect(deps.changed).not.toHaveBeenCalled()
  })
})

describe('unconfirmed outcomes', () => {
  it('gates only its own actor and target with the unconfirmed message and a locked replay', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TypeError('Failed to fetch')))
    const admitted = feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал')
    await feedback.run(admitted, 7)
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: false })
    expect(feedback.gateFor('acct-b', 'TEXT', 'chan-1')).toBeUndefined()
    expect(feedback.error.value).toBe(UNCONFIRMED)
    expect(deps.done).not.toHaveBeenCalled()
  })

  it('keeps a late lost response guarding its origin without presenting it', async () => {
    let rejectHeld!: (reason: unknown) => void
    const held = new Promise<Response>((_resolve, reject) => { rejectHeld = reject })
    const { deps, feedback } = harness(() => held)
    const admitted = feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал')
    const pending = feedback.run(admitted, 7)
    feedback.bump()
    rejectHeld(new TypeError('Failed to fetch'))
    await pending
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: false })
    expect(feedback.error.value, 'a late outcome never presents into the moved context').toBe('')
    expect(deps.done).not.toHaveBeenCalled()
  })

  it('keeps independent gates for two targets across an A→B→A revisit', async () => {
    let fail = true
    const { feedback } = harness(() => fail ? Promise.reject(new TypeError('Failed to fetch')) : new Response(receipt('x'), { status: 200 }))
    await feedback.run(feedback.admit('acct-a', 'TEXT', 'chan-1', 'Один'), 7)
    fail = false
    await feedback.run(feedback.admit('acct-a', 'TEXT', 'chan-2', 'Два'), 7)
    fail = true
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раз'), 7)
    feedback.bump(); feedback.bump()
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.message).toBe(UNCONFIRMED)
    expect(feedback.gateFor('acct-a', 'CATEGORY', 'cat-1')?.message).toBe(UNCONFIRMED)
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-2')).toBeUndefined()
    expect(feedback.gatesFor('acct-a').map((gate) => gate.attempt.targetId)).toEqual(['chan-1', 'cat-1'])
    expect(feedback.gatesFor('acct-b'), 'another actor never sees the origin gates').toHaveLength(0)
  })

  it('never gates or presents after disposal', async () => {
    let rejectHeld!: (reason: unknown) => void
    const held = new Promise<Response>((_resolve, reject) => { rejectHeld = reject })
    const scope = effectScope()
    const inner = scope.run(() => harness(() => held))!
    const pending = inner.feedback.run(inner.feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал'), 7)
    scope.stop()
    rejectHeld(new TypeError('Failed to fetch'))
    await pending
    expect(inner.feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
    expect(inner.feedback.error.value).toBe('')
    expect(inner.deps.done).not.toHaveBeenCalled()
  })
})

describe('definite rejections', () => {
  it('refreshes real permissions on 403 without a gate', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TopologyMutationError('Нет права', 403, 'FORBIDDEN')))
    await feedback.run(feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал'), 7)
    expect(feedback.error.value).toBe('Нет доступа к этому действию.')
    expect(deps.refreshPermissions).toHaveBeenCalledTimes(1)
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
  })

  it('keeps the shared 409 message and signals the authoritative readback', async () => {
    const { deps, feedback } = harness(() => Promise.reject(new TopologyMutationError('Категория не пуста, не существует или состояние устарело', 409, 'CONFLICT')))
    await feedback.run(feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел'), 7)
    expect(feedback.error.value).toBe('Данные изменились. Обновите их перед повтором.')
    expect(deps.changed).toHaveBeenCalledTimes(1)
    expect(feedback.gateFor('acct-a', 'CATEGORY', 'cat-1')).toBeUndefined()
  })

  it('follows the 401 session path without a gate', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Нет сессии', 401, 'UNAUTHORIZED')))
    await feedback.run(feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал'), 7)
    expect(feedback.error.value).toBe('Сессия завершена. Войдите снова.')
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
  })

  it('keeps 429/503 as definite rejections that retain the same-command nonce', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Fixture HTTP 503', 503, 'UNAVAILABLE')))
    const admitted = feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал')
    await feedback.run(admitted, 7)
    expect(feedback.error.value).toBe('Сервис временно не отвечает. Попробуйте позже.')
    expect(feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
    expect(feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал').nonce, 'the deliberate retry re-issues the same command').toBe(admitted.nonce)
  })

  it('treats an off-contract 404 as a target-specific denial without a gate', async () => {
    const category = harness(() => Promise.reject(new TopologyMutationError('Нет', 404, 'NOT_FOUND')))
    await category.feedback.run(category.feedback.admit('acct-a', 'CATEGORY', 'cat-1', 'Раздел'), 7)
    expect(category.feedback.error.value).toBe('Раздел не найден.')
    expect(category.feedback.gateFor('acct-a', 'CATEGORY', 'cat-1')).toBeUndefined()
    const text = harness(() => Promise.reject(new TopologyMutationError('Нет', 404, 'NOT_FOUND')))
    await text.feedback.run(text.feedback.admit('acct-a', 'VOICE', 'voice-1', 'Голос'), 7)
    expect(text.feedback.error.value).toBe('Канал не найден.')
  })
})

describe('receipt readback and replay', () => {
  async function gated(fixture: Harness, kind: 'CATEGORY' | 'TEXT' | 'VOICE' = 'TEXT', targetId = 'chan-1', targetName = 'Канал'): Promise<ReturnType<typeof fixture.feedback.admit>> {
    const admitted = fixture.feedback.admit('acct-a', kind, targetId, targetName)
    await fixture.feedback.run(admitted, 7)
    return admitted
  }

  it('resolves the gate with confirmation when the actor receipt matches actor/nonce/target', async () => {
    const fixture = harness((url, init) => init.method === 'GET' ? new Response(receipt(nonceFromUrl(url), 'TEXT_CHANNEL', 'chan-1'), { status: 200 }) : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.message).toBe(UNCONFIRMED)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
    expect(fixture.deps.done).toHaveBeenCalledWith(CONFIRMED)
    expect(fixture.deps.changed).toHaveBeenCalledTimes(1)
  })

  it('never accepts a receipt that does not match the attempt target', async () => {
    for (const mismatch of [{ type: 'TEXT_CHANNEL', id: 'other-channel' }, { type: 'VOICE_CHANNEL', id: 'chan-1' }]) {
      const fixture = harness((url, init) => init.method === 'GET' ? new Response(receipt(nonceFromUrl(url), mismatch.type, mismatch.id), { status: 200 }) : Promise.reject(new TypeError('Failed to fetch')))
      const admitted = await gated(fixture)
      await fixture.feedback.check(admitted)
      expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.replayPermitted, 'a mismatched receipt never proves the attempt').toBe(false)
      expect(fixture.feedback.error.value).toBe(NOT_PROVEN)
      expect(fixture.deps.done).not.toHaveBeenCalled()
    }
  })

  it('keeps the gate when the receipt is missing because absence never proves non-execution', async () => {
    const fixture = harness((_url, init) => init.method === 'GET' ? new Response('', { status: 404 }) : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toEqual({ attempt: admitted, message: UNCONFIRMED, replayPermitted: true })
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
    releaseGet(new Response(receipt(admitted.nonce, 'TEXT_CHANNEL', 'chan-1'), { status: 200 }))
    await checking
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
    expect(fixture.deps.done).not.toHaveBeenCalled()
    expect(fixture.deps.changed).not.toHaveBeenCalled()
  })

  it('keeps the gate and reports the failure when the check itself fails', async () => {
    const fixture = harness((_url, init) => init.method === 'GET'
      ? Promise.reject(new TopologyMutationError('Сбой', 500, 'INTERNAL'))
      : Promise.reject(new TypeError('Failed to fetch')))
    const admitted = await gated(fixture)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.message).toBe(UNCONFIRMED)
    expect(fixture.feedback.error.value).toBe('Сервис временно не отвечает. Попробуйте позже.')
  })

  it('confirms the explicit same-command replay and re-issues the identical nonce', async () => {
    const posts: Array<Record<string, unknown>> = []
    const fixture = harness((_url, init) => {
      if (init.method === 'GET') return new Response('', { status: 404 })
      posts.push(bodyOf({ init }))
      return posts.length === 1 ? Promise.reject(new TypeError('Failed to fetch')) : new Response(receipt('fixed', 'TEXT_CHANNEL', 'chan-1'), { status: 200 })
    })
    const admitted = await gated(fixture)
    await fixture.feedback.replay(admitted, 7)
    expect(fixture.calls, 'a replay before the verified check is refused without any request').toHaveLength(1)
    expect(posts).toHaveLength(1)
    await fixture.feedback.check(admitted)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.replayPermitted, 'the verified missing receipt unlocks the deliberate replay').toBe(true)
    await fixture.feedback.replay(admitted, 8)
    expect(posts[1], 'the replay re-issues the identical command at the confirmed revision').toEqual({ expected_revision: 8, confirm_archive: true, client_request_id: admitted.nonce })
    // A gated replay success is server-confirmed, not a fresh first success.
    expect(fixture.deps.done).toHaveBeenCalledWith(CONFIRMED)
    expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')).toBeUndefined()
  })

  it('keeps the replay locked after a failed or unauthorized check', async () => {
    for (const status of [500, 403]) {
      const fixture = harness((_url, init) => init.method === 'GET'
        ? Promise.reject(new TopologyMutationError('Сбой', status, 'CHECK_FAILED'))
        : Promise.reject(new TypeError('Failed to fetch')))
      const admitted = await gated(fixture)
      await fixture.feedback.check(admitted)
      expect(fixture.feedback.gateFor('acct-a', 'TEXT', 'chan-1')?.replayPermitted, `a ${status} check never unlocks the replay`).toBe(false)
      const before = fixture.calls.length
      await fixture.feedback.replay(admitted, 7)
      expect(fixture.calls, 'after a failed or unauthorized check only the retry-check option remains').toHaveLength(before)
    }
  })
})

describe('presentation copy', () => {
  it('keeps the kind prompt and a voice outcome that never promises a physical disconnect', () => {
    expect(removePrompt('CATEGORY')).toEqual({ label: 'Удалить', outcome: 'Пустой раздел будет удалён.' })
    expect(removePrompt('TEXT')).toEqual({ label: 'Архивировать', outcome: 'Канал скроется из списка, а история сообщений сохранится.' })
    const voice = removePrompt('VOICE')
    expect(voice.label).toBe('Закрыть')
    expect(voice.outcome).toContain('media-доступа')
    expect(voice.outcome).not.toContain('Участники будут отключены')
  })

  it('clears the command feedback on a context bump', async () => {
    const { feedback } = harness(() => Promise.reject(new TopologyMutationError('Fixture HTTP 503', 503, 'UNAVAILABLE')))
    await feedback.run(feedback.admit('acct-a', 'TEXT', 'chan-1', 'Канал'), 7)
    expect(feedback.error.value).not.toBe('')
    feedback.bump()
    expect(feedback.error.value).toBe('')
  })
})