import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

import { createCategoryDeleteCommand } from './category_delete_command'
import type { TopologyCategory } from './topology_client'

const empty: TopologyCategory = { id: 'qa-empty', name: 'Пустой раздел', position: 0, channels: [] }; const full: TopologyCategory = { id: 'qa-full', name: 'Заполненный', position: 1, channels: [{ id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false }] }

function setup() {
  const state = reactive({ accountId: 'qa-admin', categories: [empty, full] as TopologyCategory[], revision: 7, selectedCategoryId: 'qa-empty' })
  const busy = ref(false), mutating = ref(false), localError = ref<string | null>(null), localStatus = ref<string | null>(null)
  const changed = vi.fn()
  const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'qa-empty', revision: 8 })))
  let resolveAsk!: (confirmed: boolean) => void
  const confirmation = {
    ask: vi.fn(() => new Promise<boolean>(resolve => { resolveAsk = resolve })),
    cancel: vi.fn(() => { resolveAsk(false); return true }),
  }
  const command = createCategoryDeleteCommand({
    snapshot: () => ({ ...state }),
    selected: () => state.categories.find(({ id }) => id === state.selectedCategoryId),
    busy: () => busy.value,
    mutating, localError, localStatus,
    resetFeedback: () => { localError.value = null; localStatus.value = null },
    changed,
    confirmation: () => confirmation,
    request,
  })
  return { state, busy, mutating, localError, localStatus, changed, request, confirmation, settleAsk: (confirmed: boolean) => resolveAsk(confirmed), command }
}

describe('category delete command', () => {
  it('rejects a nonempty target, a missing selection and a pending command without asking', async () => {
    const { state, busy, confirmation, request, command } = setup()
    busy.value = true
    await command.remove()
    expect(confirmation.ask).not.toHaveBeenCalled()
    busy.value = false
    state.selectedCategoryId = 'qa-full'
    await command.remove()
    expect(confirmation.ask, 'the nonempty selected category never asks').not.toHaveBeenCalled()
    state.selectedCategoryId = ''
    await command.remove()
    expect(confirmation.ask).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    expect(command.confirming.value).toBe(false)
  })

  it('admits one ask per activation, ignores duplicates and releases the guard on cancel', async () => {
    const { confirmation, request, command } = setup()
    const running = command.remove()
    expect(command.confirming.value, 'the admission lands synchronously before the nextTick').toBe(true)
    await command.remove()
    expect(confirmation.ask, 'the duplicate activation never asks again').toHaveBeenCalledTimes(1)
    confirmation.cancel()
    await running
    expect(command.confirming.value).toBe(false)
    expect(request, 'a cancelled confirmation never issues a DELETE').not.toHaveBeenCalled()
  })

  it('keeps the busy truth on the admitted DELETE, maps the 503 and reads back on success', async () => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    const { settleAsk, request, mutating, localStatus, localError, changed, command } = setup()
    request.mockImplementation(() => held.then(() => new Response(JSON.stringify({ error: { message: 'Fixture HTTP 503' } }), { status: 503 })))
    const failed = command.remove()
    expect(command.confirming.value).toBe(true)
    settleAsk(true)
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    expect(mutating.value, 'only the admitted DELETE owns the mutating gate').toBe(true)
    expect(command.confirming.value, 'the confirming guard is released before the DELETE').toBe(false)
    release()
    await failed
    expect(localError.value).toBe('Fixture HTTP 503')
    expect(localStatus.value).toBeNull()
    expect(changed, 'the failed DELETE still triggers the parent readback').toHaveBeenCalledTimes(1)
    expect(String(request.mock.calls[0][0])).toContain('/api/v1/admin/categories/qa-empty?expected_revision=7')
    expect((request.mock.calls[0][1] as RequestInit).method).toBe('DELETE')
    request.mockResolvedValue(new Response(JSON.stringify({ id: 'qa-empty', revision: 8 })))
    const admitted = command.remove()
    settleAsk(true)
    await admitted
    expect(mutating.value).toBe(false)
    expect(localStatus.value).toBe('Пустой раздел удалён. Обновляем список.')
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it('cancels the confirmation when the selection switches and never issues a DELETE', async () => {
    const { state, confirmation, request, command } = setup()
    const running = command.remove()
    state.selectedCategoryId = 'qa-full'
    await nextTick()
    expect(confirmation.cancel, 'the watcher cancels the stale confirmation').toHaveBeenCalledTimes(1)
    await running
    expect(request, 'the stale confirmation never issues a DELETE').not.toHaveBeenCalled()
    expect(command.confirming.value).toBe(false)
  })

  it('never issues a DELETE when the answer confirms after the selection switched in the same task', async () => {
    const { state, settleAsk, request, command } = setup()
    const running = command.remove()
    state.selectedCategoryId = 'qa-full'
    settleAsk(true)
    await running
    expect(request, 'the post-answer re-guard blocks the stale DELETE').not.toHaveBeenCalled()
    expect(command.confirming.value).toBe(false)
  })

  it('keeps the structure-change message and readback for a changed category list', async () => {
    const { state, settleAsk, request, localError, changed, command } = setup()
    const running = command.remove()
    state.categories = [empty]
    state.revision = 8
    settleAsk(true)
    await running
    expect(localError.value).toContain('Структура изменилась')
    expect(changed, 'the stale structure answer still triggers the parent readback').toHaveBeenCalledTimes(1)
    expect(request, 'a stale structure answer never issues a DELETE').not.toHaveBeenCalled()
  })
})