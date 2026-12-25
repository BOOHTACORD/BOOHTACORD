import { describe, expect, it, vi } from 'vitest'

import { createVoiceCloseEditor } from './voice_close_editor'
import type { TopologyCategory } from './topology_client'

const voice = { id: 'voice-1', name: 'Команда', kind: 'VOICE' as const, position: 0, admissionClosed: false }
const categories: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [voice] }]

describe('VOICE close admission editor', () => {
  it('waits for asynchronous confirmation before closing admission', async () => {
    let decide!: (value: boolean) => void
    const confirmation = new Promise<boolean>((resolve) => { decide = resolve })
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'voice-1', revision: 8, revoked_leases: 0 })))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }),
      vi.fn(), () => confirmation, request)
    const action = editor.close()
    expect(request).not.toHaveBeenCalled()
    decide(true)
    await expect(action).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[0][1].body))).toEqual({ expected_revision: 7 })
  })

  it('keeps an asynchronously cancelled close out of the API', async () => {
    const request = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }),
      vi.fn(), async () => false, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(request).not.toHaveBeenCalled()
  })

  it('requires confirmation and rejects TEXT or already closed channels', async () => {
    const request = vi.fn()
    const confirm = vi.fn().mockReturnValue(false)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Участникам будет отправлена причина'), expect.any(Function))
    expect(request).not.toHaveBeenCalled()
    const closed = [{ ...categories[0]!, channels: [{ ...voice, admissionClosed: true }] }]
    const closedEditor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: closed, revision: 8, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(closedEditor.close()).resolves.toBe(false)
  })

  it('does not close admission when account or confirmed target changes during the prompt', async () => {
    let accountId = 'account-1'
    let revision = 7
    let currentCategories = categories
    const request = vi.fn()
    const editor = createVoiceCloseEditor(
      () => ({ accountId, categories: currentCategories, revision, selectedChannelId: 'voice-1' }),
      vi.fn(), async (_message, stillCurrent) => {
        accountId = 'account-2'
        expect(stillCurrent()).toBe(false)
        return true
      }, request,
    )

    await expect(editor.close()).resolves.toBe(false)
    expect(request).not.toHaveBeenCalled()

    accountId = 'account-1'
    revision = 7
    currentCategories = categories
    const staleTarget = createVoiceCloseEditor(
      () => ({ accountId, categories: currentCategories, revision, selectedChannelId: 'voice-1' }),
      vi.fn(), async (_message, stillCurrent) => {
        revision = 8
        currentCategories = [{ ...categories[0]!, channels: [] }]
        expect(stillCurrent()).toBe(false)
        return true
      }, request,
    )
    await expect(staleTarget.close()).resolves.toBe(false)
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps the disconnection pending after success even with zero logical leases, then finalizes only when server topology omits the channel', async () => {
    let revision = 7
    let current = categories
    const changed = vi.fn()
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'voice-1', revision: 8, revoked_leases: 0 })))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision, selectedChannelId: 'voice-1' }), changed, () => true, request)
    await expect(editor.close()).resolves.toBe(true)
    expect(editor.phase.value).toBe('pending')
    expect(editor.status.value).toContain('Отключаем текущих участников')
    expect(changed).toHaveBeenCalledTimes(1)
    revision = 8
    current = [{ ...categories[0]!, channels: [{ ...voice, admissionClosed: true }] }]
    editor.sync()
    expect(editor.phase.value).toBe('pending')
    expect(editor.needsRefresh.value).toBe(false)
    revision = 9
    current = [{ ...categories[0]!, channels: [] }]
    editor.sync()
    expect(editor.phase.value).toBe('finalized')
    expect(editor.status.value).toContain('сервером')
  })

  it('retains the selected channel after 409 and allows retry only after a new revision', async () => {
    let revision = 7
    const changed = vi.fn()
    const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'voice-1', revision: 9, revoked_leases: 1 })))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision, selectedChannelId: 'voice-1' }), changed, () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.needsRefresh.value).toBe(true)
    expect(changed).toHaveBeenCalledTimes(1)
    await expect(editor.close()).resolves.toBe(false)
    revision = 8
    editor.sync()
    await expect(editor.close()).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ expected_revision: 8 })
  })
})

// Issue #956 U15 B packet 2a: the admin voice-close command keeps its failure contract. A lost
// response is an unconfirmed outcome — the command is blocked behind an explicit authoritative
// state check (a genuinely new snapshot resolves it) and the accepted revision never advances on
// the client's uncertainty; 401/403/404 retire the command until a new account; 429/503 stay
// definite retryable rejections behind a fresh confirmation; a late result of a moved account or a
// disposed editor is discarded instead of landing on the new actor.
describe('VOICE close command feedback (issue #956 U15 B packet 2a)', () => {
  const okResponse = () => new Response(JSON.stringify({ id: 'voice-1', revision: 8, revoked_leases: 0 }))
  const unconfirmed = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'

  it('treats a lost response as an unconfirmed outcome that blocks the command until a new snapshot', async () => {
    const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), changed, () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.error.value).toBe(unconfirmed)
    expect(editor.needsRefresh.value).toBe(true)
    expect(changed, 'the state check is an explicit pull; the unconfirmed outcome never auto-reads').not.toHaveBeenCalled()
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'no POST before the state check proves the current state').toHaveBeenCalledTimes(1)
  })

  it('re-admits a deliberate retry with the current revision after the check proves the channel still open', async () => {
    let current = categories
    const request = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okResponse())
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.needsRefresh.value).toBe(true)
    current = [{ ...categories[0]!, channels: [{ ...voice, admissionClosed: false }] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'a new authoritative snapshot resolves the unconfirmed outcome').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ expected_revision: 7 })
  })

  it('moves to the server-confirmed pending phase when the check proves the channel closed', async () => {
    let current = categories
    const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    current = [{ ...categories[0]!, channels: [{ ...voice, admissionClosed: true }] }]
    editor.sync()
    expect(editor.needsRefresh.value).toBe(false)
    expect(editor.phase.value).toBe('pending')
    expect(editor.status.value).toContain('Отключаем текущих участников')
  })

  it('retires the command when a check snapshot no longer contains the channel', async () => {
    let current = categories
    const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    current = [{ ...categories[0]!, channels: [] }]
    editor.sync()
    expect(editor.needsRefresh.value).toBe(false)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'a vanished channel is never mutated again').toHaveBeenCalledTimes(1)
  })

  it.each([[403, 'Нет доступа к этому действию.'], [401, 'Сессия завершена. Войдите снова.'], [404, 'Запрошенный ресурс не найден.']])('retires the command on %i without a blind retry', async (status, message) => {
    let accountId = 'account-1'
    const request = vi.fn().mockResolvedValue(new Response(null, { status }))
    const editor = createVoiceCloseEditor(() => ({ accountId, categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.error.value).toBe(message)
    expect(editor.blocked.value).toBe(true)
    expect(editor.needsRefresh.value, 'a retired command gets no state-check path').toBe(false)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'a retired command never blindly retries').toHaveBeenCalledTimes(1)
    accountId = 'account-2'
    editor.sync()
    expect(editor.blocked.value, 'a new account lifts the retirement').toBe(false)
    expect(editor.error.value).toBeNull()
    request.mockResolvedValue(okResponse())
    await expect(editor.close()).resolves.toBe(true)
  })

  it.each([[503, 'Сервис временно не отвечает. Попробуйте позже.'], [429, 'Слишком много запросов. Подождите немного и повторите попытку.']])('keeps a deliberate retry on %i behind a fresh confirmation', async (status, message) => {
    const request = vi.fn().mockResolvedValueOnce(new Response(null, { status })).mockResolvedValueOnce(okResponse())
    const confirm = vi.fn().mockResolvedValue(true)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.error.value).toBe(message)
    expect(editor.blocked.value).toBe(false)
    expect(editor.needsRefresh.value, 'a definite rejection needs no state check').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(confirm, 'the retry is a fresh deliberate confirmation').toHaveBeenCalledTimes(2)
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ expected_revision: 7 })
  })

  it('discards a late success when the account moved during the held POST', async () => {
    let accountId = 'account-1'
    let respond!: (value: Response) => void
    const request = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { respond = resolve }))
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId, categories, revision: 7, selectedChannelId: 'voice-1' }), changed, () => true, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    accountId = 'account-2'
    respond(okResponse())
    await expect(action).resolves.toBe(true)
    expect(editor.closingChannelId.value, 'the late result never lands on the new account').toBe('')
    expect(editor.status.value).toBeNull()
    expect(changed).not.toHaveBeenCalled()
  })

  it('discards a late result after the editor was disposed', async () => {
    let respond!: (value: Response) => void
    const request = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { respond = resolve }))
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), changed, () => true, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    editor.dispose()
    respond(okResponse())
    await expect(action).resolves.toBe(true)
    expect(editor.closingChannelId.value, 'a disposed editor is never written by a late result').toBe('')
    expect(changed).not.toHaveBeenCalled()
  })
})

// Issue #956 U15 B packet 2a review correction: the command owns its confirmation admission
// synchronously and requires a real account before the dialog; its settled proof (phase/status/
// closing target) and the unconfirmed-outcome gate belong to the account+target context that
// raised them — an explicit account or target change voids them for the new context but never
// forgets them for the gated one (no blind replay), and the account-scoped retirement survives a
// target switch. The context fence is detected in sync(), which the component feeds from the
// actual accountId/selection props.
describe('VOICE close review corrections (issue #956 U15 B packet 2a)', () => {
  const okResponse = () => new Response(JSON.stringify({ id: 'voice-1', revision: 8, revoked_leases: 0 }))
  const okResponseFor = (id: string) => new Response(JSON.stringify({ id, revision: 8, revoked_leases: 0 }))
  const unconfirmed = 'Не удалось подтвердить результат действия. Проверьте текущее состояние перед повтором.'
  const voice2 = { id: 'voice-2', name: 'Резерв', kind: 'VOICE' as const, position: 1, admissionClosed: false }
  const twoVoices: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [voice, voice2] }]

  it('refuses a second close while the confirmation is held', async () => {
    let decide!: (value: boolean) => void
    const confirmation = new Promise<boolean>((resolve) => { decide = resolve })
    const confirm = vi.fn().mockReturnValue(confirmation)
    const request = vi.fn().mockResolvedValue(okResponse())
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), confirm, request)
    const first = editor.close()
    const second = editor.close()
    decide(true)
    await expect(second).resolves.toBe(false)
    expect(confirm, 'the held confirmation is never re-asked').toHaveBeenCalledTimes(1)
    await expect(first).resolves.toBe(true)
    expect(request, 'the admitted attempt is exactly one mutation').toHaveBeenCalledTimes(1)
  })

  it('drops the close when the editor is disposed while the confirmation is held', async () => {
    let decide!: (value: boolean) => void
    const confirmation = new Promise<boolean>((resolve) => { decide = resolve })
    const request = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => confirmation, request)
    const action = editor.close()
    editor.dispose()
    decide(true)
    await expect(action).resolves.toBe(false)
    expect(request, 'a disposed editor never issues the destructive POST').not.toHaveBeenCalled()
  })

  it('does not confirm or POST without a real account', async () => {
    const confirm = vi.fn().mockResolvedValue(true)
    const request = vi.fn().mockResolvedValue(okResponse())
    const editor = createVoiceCloseEditor(() => ({ categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(confirm, 'a missing account never opens the confirmation').not.toHaveBeenCalled()
    expect(request, 'a missing account never issues the POST').not.toHaveBeenCalled()
  })

  it('does not leak the unconfirmed outcome to an explicitly different target', async () => {
    let selectedChannelId = 'voice-1'
    const request = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(okResponseFor('voice-2'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.error.value).toBe(unconfirmed)
    expect(editor.needsRefresh.value).toBe(true)
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.error.value, "the old target's settled feedback never leaks to the new one").toBeNull()
    expect(editor.needsRefresh.value, 'the unconfirmed gate belongs to the gated target only').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(request, 'the new target is admitted exactly once').toHaveBeenCalledTimes(2)
    expect(request.mock.calls[1][0], 'the admitted mutation targets the new channel').toContain('voice-2')
  })

  it('keeps the unconfirmed gate when the gated target returns', async () => {
    let selectedChannelId = 'voice-1'
    const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.needsRefresh.value, "the new target is never blocked by the old target's outcome").toBe(false)
    selectedChannelId = 'voice-1'
    editor.sync()
    expect(editor.needsRefresh.value, 'returning to the gated target re-applies its gate — no blind replay').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'the gated target is never blind-retried').toHaveBeenCalledTimes(1)
  })

  it('does not leak the settled pending proof across an account change', async () => {
    let accountId = 'account-1'
    const request = vi.fn().mockResolvedValue(okResponse())
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId, categories, revision: 7, selectedChannelId: 'voice-1' }), changed, () => true, request)
    await expect(editor.close()).resolves.toBe(true)
    expect(editor.phase.value).toBe('pending')
    expect(editor.closingChannelId.value).toBe('voice-1')
    accountId = 'account-2'
    editor.sync()
    expect(editor.phase.value, "the old account's pending proof never lands on the new account").toBe('idle')
    expect(editor.status.value).toBeNull()
    expect(editor.closingChannelId.value).toBe('')
    expect(changed, 'the context change is client-side only').toHaveBeenCalledTimes(1)
  })

  it('does not leak a settled failure message across an account change', async () => {
    let accountId = 'account-1'
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    const editor = createVoiceCloseEditor(() => ({ accountId, categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.error.value).toBe('Сервис временно не отвечает. Попробуйте позже.')
    accountId = 'account-2'
    editor.sync()
    expect(editor.error.value, "the old account's settled feedback never leaks to the new account").toBeNull()
  })

  it('retains the account-scoped retirement across an explicit target change', async () => {
    let selectedChannelId = 'voice-1'
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 403 }))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.blocked.value).toBe(true)
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.blocked.value, 'the retirement is account-scoped, not target-scoped').toBe(true)
    expect(editor.error.value, 'the retirement message stays visible for the retired command').toBe('Нет доступа к этому действию.')
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'the retired command never retries on another target').toHaveBeenCalledTimes(1)
  })

  it('discards a held result that lands after an explicit target change', async () => {
    let selectedChannelId = 'voice-1'
    let respond!: (value: Response) => void
    const request = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { respond = resolve }))
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), vi.fn(), () => true, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    selectedChannelId = 'voice-2'
    editor.sync()
    respond(okResponseFor('voice-1'))
    await expect(action).resolves.toBe(true)
    expect(editor.closingChannelId.value, 'the held result never lands on the moved target').toBe('')
    expect(editor.status.value).toBeNull()
    expect(changed).not.toHaveBeenCalled()
  })
})

// Issue #956 U15 B packet 2a review round 2: the unconfirmed-outcome gate is a per account+target
// context record, not a single slot — a second target's uncertain outcome never overwrites the
// first target's gate, and another actor's ACL-filtered snapshot never resolves it: only the gated
// actor's own new authoritative read does, and it then resolves that actor's gates with explicit
// evidence. A monotonic context generation fences held confirmations and late POST results across
// an A→B→A revisit that strict current-snapshot equality cannot see (ABA).
describe('VOICE close review round 2 (issue #956 U15 B packet 2a)', () => {
  const okResponseFor = (id: string) => new Response(JSON.stringify({ id, revision: 8, revoked_leases: 0 }))
  const voice2 = { id: 'voice-2', name: 'Резерв', kind: 'VOICE' as const, position: 1, admissionClosed: false }
  const twoVoices: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [voice, voice2] }]

  it('keeps every gated target gate when the same actor revisits targets (A→B→A)', async () => {
    let selectedChannelId = 'voice-1'
    let current = twoVoices
    const confirm = vi.fn().mockResolvedValue(true)
    const request = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(okResponseFor('voice-1'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.needsRefresh.value).toBe(true)
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.needsRefresh.value, 'the second target is never blocked by the first target outcome').toBe(false)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.needsRefresh.value).toBe(true)
    selectedChannelId = 'voice-1'
    editor.sync()
    expect(editor.needsRefresh.value, 'the first target gate survives the second target gate — no single-slot overwrite').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'the revisited gated target is never blind-retried').toHaveBeenCalledTimes(2)
    expect(confirm, 'the gated revisit never opens a confirmation').toHaveBeenCalledTimes(2)
    current = [{ ...twoVoices[0]!, channels: [{ ...voice }, { ...voice2 }] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'the same actor fresh full read resolves both targets gates with explicit evidence').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(request, 'the proven deliberate retry is admitted').toHaveBeenCalledTimes(3)
    expect(confirm, 'the retry is a fresh deliberate confirmation').toHaveBeenCalledTimes(3)
  })

  it('never resolves one actor gate with another actor ACL-filtered view (actor1→actor2→actor1)', async () => {
    let accountId = 'account-1'
    let selectedChannelId = 'voice-1'
    let current = twoVoices
    const confirm = vi.fn().mockResolvedValue(true)
    const request = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(okResponseFor('voice-1'))
    const editor = createVoiceCloseEditor(() => ({ accountId, categories: current, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(editor.needsRefresh.value).toBe(true)
    const otherActorView: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [{ ...voice2 }] }]
    accountId = 'account-2'
    current = otherActorView
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.needsRefresh.value, 'the other actor is never blocked by the first actor outcome').toBe(false)
    accountId = 'account-1'
    current = twoVoices
    selectedChannelId = 'voice-1'
    editor.sync()
    expect(editor.needsRefresh.value, 'returning to the gated actor+target without a fresh read re-applies the gate').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'no POST before a fresh proof for the correct actor+target').toHaveBeenCalledTimes(1)
    expect(confirm, 'no confirmation for the blind revisit').toHaveBeenCalledTimes(1)
    current = [{ ...twoVoices[0]!, channels: [{ ...voice }, { ...voice2 }] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'the gated actor own fresh read resolves the gate').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(request, 'the proven deliberate retry is admitted').toHaveBeenCalledTimes(2)
  })

  it('refuses a held confirmation whose context left and returned (ABA generation fence)', async () => {
    let selectedChannelId = 'voice-1'
    let decide!: (value: boolean) => void
    const confirmation = new Promise<boolean>((resolve) => { decide = resolve })
    const confirm = vi.fn().mockReturnValue(confirmation)
    const request = vi.fn().mockResolvedValue(okResponseFor('voice-1'))
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    const action = editor.close()
    selectedChannelId = 'voice-2'
    editor.sync()
    selectedChannelId = 'voice-1'
    editor.sync()
    decide(true)
    await expect(action).resolves.toBe(false)
    expect(request, 'the ABA-changed context never issues the POST the held confirmation confirmed for').not.toHaveBeenCalled()
    expect(confirm, 'the confirmation is asked exactly once').toHaveBeenCalledTimes(1)
  })

  it('discards a late POST result after the context left and returned (ABA generation fence)', async () => {
    let selectedChannelId = 'voice-1'
    let respond!: (value: Response) => void
    const request = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { respond = resolve }))
    const changed = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: twoVoices, revision: 7, selectedChannelId }), changed, () => true, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    selectedChannelId = 'voice-2'
    editor.sync()
    selectedChannelId = 'voice-1'
    editor.sync()
    respond(okResponseFor('voice-1'))
    await expect(action).resolves.toBe(true)
    expect(editor.closingChannelId.value, 'the late result never updates the returned scope').toBe('')
    expect(editor.status.value).toBeNull()
    expect(editor.phase.value, 'the late result never moves the returned scope phase').toBe('idle')
    expect(changed, 'the late result never triggers a context change').not.toHaveBeenCalled()
  })
})

// Issue #956 U15 B packet 2a review round 3: the outcome guard belongs to the account+target that
// raised the POST even when the presentation moved before the outcome settled. A lost response that
// settles after A→B or an A→B→A revisit, and a confirmed late success, all leave guard evidence for
// the origin until that actor's own genuinely new authoritative read — zero repeat mutation or
// confirmation against the stale snapshot, an unrelated target never gated, and the origin's settled
// feedback never surfaced into the moved scope.
describe('VOICE close review round 3 (issue #956 U15 B packet 2a)', () => {
  const okResponseFor = (id: string) => new Response(JSON.stringify({ id, revision: 8, revoked_leases: 0 }))
  const voice2 = { id: 'voice-2', name: 'Резерв', kind: 'VOICE' as const, position: 1, admissionClosed: false }
  const twoVoices: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [voice, voice2] }]

  it('keeps the uncertain guard when a lost response settles after the selection moved away (A→B)', async () => {
    let selectedChannelId = 'voice-1'
    let current = twoVoices
    let rejectPost!: (reason: unknown) => void
    const request = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((_resolve, reject) => { rejectPost = reject }))
      .mockResolvedValue(okResponseFor('voice-1'))
    const confirm = vi.fn().mockResolvedValue(true)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    selectedChannelId = 'voice-2'
    editor.sync()
    expect(editor.needsRefresh.value, 'the new target is never blocked while the first outcome is in flight').toBe(false)
    rejectPost(new TypeError('Failed to fetch'))
    await expect(action).resolves.toBe(false)
    expect(editor.needsRefresh.value, 'the moved scope is never gated by the origin outcome').toBe(false)
    expect(editor.error.value, 'the origin unconfirmed message never surfaces into the moved scope').toBeNull()
    selectedChannelId = 'voice-1'
    editor.sync()
    expect(editor.needsRefresh.value, 'the lost response keeps its guard for the origin target across the selection move').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'no duplicate POST against the unchanged stale snapshot').toHaveBeenCalledTimes(1)
    expect(confirm, 'no duplicate confirmation either').toHaveBeenCalledTimes(1)
    current = [{ ...twoVoices[0]!, channels: [{ ...voice }, { ...voice2 }] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'the same actor fresh full read resolves the guard').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(request, 'the proven deliberate retry is admitted').toHaveBeenCalledTimes(2)
    expect(confirm, 'the retry is a fresh deliberate confirmation').toHaveBeenCalledTimes(2)
  })

  it('keeps the uncertain guard when a lost response settles after an A→B→A revisit (ABA)', async () => {
    let selectedChannelId = 'voice-1'
    let current = twoVoices
    let rejectPost!: (reason: unknown) => void
    const request = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((_resolve, reject) => { rejectPost = reject }))
      .mockResolvedValue(okResponseFor('voice-1'))
    const confirm = vi.fn().mockResolvedValue(true)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    selectedChannelId = 'voice-2'
    editor.sync()
    selectedChannelId = 'voice-1'
    editor.sync()
    rejectPost(new TypeError('Failed to fetch'))
    await expect(action).resolves.toBe(false)
    expect(editor.needsRefresh.value, 'the ABA revisit cannot erase the guard the lost response owes the origin target').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'no duplicate POST against the unchanged stale snapshot').toHaveBeenCalledTimes(1)
    expect(confirm, 'no duplicate confirmation either').toHaveBeenCalledTimes(1)
    current = [{ ...twoVoices[0]!, channels: [{ ...voice }, { ...voice2 }] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'the same actor fresh full read resolves the guard').toBe(false)
    await expect(editor.close()).resolves.toBe(true)
    expect(request, 'the proven deliberate retry is admitted').toHaveBeenCalledTimes(2)
  })

  it('guards a confirmed late success against a duplicate POST on the stale revision', async () => {
    let selectedChannelId = 'voice-1'
    let current = twoVoices
    let respond!: (value: Response) => void
    const request = vi.fn().mockImplementationOnce(() => new Promise<Response>((resolve) => { respond = resolve }))
    const confirm = vi.fn().mockResolvedValue(true)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision: 7, selectedChannelId }), vi.fn(), confirm, request)
    const action = editor.close()
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    selectedChannelId = 'voice-2'
    editor.sync()
    selectedChannelId = 'voice-1'
    editor.sync()
    respond(okResponseFor('voice-1'))
    await expect(action).resolves.toBe(true)
    expect(editor.closingChannelId.value, 'the late success never lands as settled proof on the returned scope').toBe('')
    expect(editor.phase.value).toBe('idle')
    expect(editor.needsRefresh.value, 'the confirmed late success guards the origin against a stale-revision duplicate').toBe(true)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'no duplicate POST against the stale revision the success was computed from').toHaveBeenCalledTimes(1)
    expect(confirm, 'no duplicate confirmation either').toHaveBeenCalledTimes(1)
    current = [{ ...twoVoices[0]!, channels: [{ ...voice, admissionClosed: true }, voice2] }]
    editor.sync()
    expect(editor.needsRefresh.value, 'the same actor fresh read resolves the guard and proves the channel closed').toBe(false)
    expect(editor.phase.value, 'the resolved truth shows the server-confirmed pending phase').toBe('pending')
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'a closed channel is never mutated again').toHaveBeenCalledTimes(1)
    expect(confirm, 'the closed channel never re-asks').toHaveBeenCalledTimes(1)
  })
})

// Issue #965 U18 B packet 2: the editor's mutation-side lines speak the approved plain closure
// vocabulary — the same admitted pending meaning the closure outcome mapping uses — so the parent
// surface never restates the technical SFU/lease progress that the authoritative phase leaf
// measures, and the confirmation stays plain Russian. The phase machine, every fence and the
// failure policy are unchanged; the technical evidence lives in the component's collapsed details
// and in the phase leaf's own disclosure.
describe('VOICE close editor vocabulary (issue #965 U18 B packet 2)', () => {
  const pendingLine = 'Вход в голосовой канал закрыт. Отключаем текущих участников — окончание отключения ещё ожидается.'
  const technicalTerms = ['SFU', 'leases', 'media', 'RTCP', 'RTP', 'LiveKit']
  const okResponse = () => new Response(JSON.stringify({ id: 'voice-1', revision: 8, revoked_leases: 0 }))
  const assertPlain = (text: string) => { for (const term of technicalTerms) expect(text, `the plain line never carries «${term}»`).not.toContain(term) }

  it('states the accepted close with the approved plain pending line, never a technical progress claim', async () => {
    const request = vi.fn().mockResolvedValue(okResponse())
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(true)
    expect(editor.phase.value).toBe('pending')
    expect(editor.status.value).toBe(pendingLine)
    assertPlain(editor.status.value!)
  })

  it('asks the plain confirmation that names the channel and the participant reason', async () => {
    const request = vi.fn().mockResolvedValue(okResponse())
    const confirm = vi.fn(async (_message: string, _stillCurrent: () => boolean) => true)
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories, revision: 7, selectedChannelId: 'voice-1' }), vi.fn(), confirm, request)
    await expect(editor.close()).resolves.toBe(true)
    const message = confirm.mock.calls[0]![0]
    expect(message).toContain('Закрыть вход в голосовой канал «Команда»?')
    expect(message).toContain('Участникам будет отправлена причина')
    assertPlain(message)
  })

  it('keeps the server-confirmed finalization plain and authoritative', async () => {
    let revision = 7
    let current = categories
    const request = vi.fn().mockResolvedValue(okResponse())
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: current, revision, selectedChannelId: 'voice-1' }), vi.fn(), () => true, request)
    await expect(editor.close()).resolves.toBe(true)
    revision = 8
    current = [{ ...categories[0]!, channels: [] }]
    editor.sync()
    expect(editor.phase.value).toBe('finalized')
    expect(editor.status.value).toContain('подтверждено сервером')
    assertPlain(editor.status.value!)
  })

  it('uses the same plain pending line for a snapshot-proven closed channel', () => {
    const closed = [{ ...categories[0]!, channels: [{ ...voice, admissionClosed: true }] }]
    const editor = createVoiceCloseEditor(() => ({ accountId: 'account-1', categories: closed, revision: 8, selectedChannelId: 'voice-1' }), vi.fn(), () => true, vi.fn())
    editor.sync()
    expect(editor.phase.value).toBe('pending')
    expect(editor.status.value).toBe(pendingLine)
    assertPlain(editor.status.value!)
  })
})
