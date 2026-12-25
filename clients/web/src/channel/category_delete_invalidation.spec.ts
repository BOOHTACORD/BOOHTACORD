import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

import { createCategoryDeleteCommand } from './category_delete_command'
import type { TopologyCategory } from './topology_client'

// Fresh category objects per setup: the eligibility test mutates the target's channels, and a shared
// fixture would leak that mutation into the later tests.
const emptyCategory = (): TopologyCategory => ({ id: 'qa-empty', name: 'Пустой раздел', position: 0, channels: [] })
const otherCategory = (): TopologyCategory => ({ id: 'qa-other', name: 'Другой раздел', position: 1, channels: [{ id: 'text-1', name: 'Чат', kind: 'TEXT', position: 0, admissionClosed: false }] })

// The same-task invalidation race the real AdminConfirmation creates: ask() opens its dialog only in
// the post-nextTick continuation, so a cancel() dispatched inside the opener's own task reports false
// and the stale dialog would open afterwards. The fake mirrors that contract — cancel() is false until
// the dialog opened, settleAsk() resolves without cancelling. These specs pin the owner-local recovery:
// the invalidation latch defers a bounded cancel until the stale ask opens, the admission token keeps a
// superseded admission's deferred callback away from a later ask, and the post-answer re-guard keeps
// blocking the DELETE. The lifecycle contract lives in category_delete_command.spec.ts.

function setup() {
  const state = reactive({ accountId: 'qa-admin', categories: [emptyCategory(), otherCategory()] as TopologyCategory[], revision: 7, selectedCategoryId: 'qa-empty' })
  const mutating = ref(false), localError = ref<string | null>(null), localStatus = ref<string | null>(null)
  const changed = vi.fn()
  const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'qa-empty', revision: 8 })))
  let resolveAsk!: (confirmed: boolean) => void
  let pending = false, opened = false
  const confirmation = {
    ask: vi.fn(() => { pending = true; return new Promise<boolean>(resolve => { resolveAsk = resolve }) }),
    cancel: vi.fn(() => { if (!pending || !opened) return false; pending = false; opened = false; resolveAsk(false); return true }),
  }
  const command = createCategoryDeleteCommand({
    snapshot: () => ({ ...state }),
    selected: () => state.categories.find(({ id }) => id === state.selectedCategoryId),
    busy: () => false,
    mutating, localError, localStatus,
    resetFeedback: () => { localError.value = null; localStatus.value = null },
    changed,
    confirmation: () => confirmation,
    request,
  })
  const settleAsk = (confirmed: boolean) => { pending = false; opened = false; resolveAsk(confirmed) }
  return { state, mutating, request, confirmation, command, settleAsk, openAsk: () => { opened = true } }
}

describe('category delete same-task invalidation', () => {
  it('a pre-answer cancel reports false and the deferred retry still closes the stale ask', async () => {
    const { state, request, confirmation, command, openAsk } = setup()
    const running = command.remove()
    expect(confirmation.cancel(), 'a cancel before the dialog opens reports false').toBe(false)
    state.selectedCategoryId = 'qa-other'
    await nextTick()
    openAsk()
    await vi.waitFor(() => expect(command.confirming.value, 'the deferred retry closes the stale ask').toBe(false), { timeout: 1000, interval: 5 })
    await running
    expect(request, 'the stale confirmation never issues a DELETE').not.toHaveBeenCalled()
  })

  it('an account switch before the answer also closes the stale ask without a DELETE', async () => {
    const { state, request, command, openAsk } = setup()
    const running = command.remove()
    state.accountId = 'qa-admin-2'
    await nextTick()
    openAsk()
    await vi.waitFor(() => expect(command.confirming.value).toBe(false), { timeout: 1000, interval: 5 })
    await running
    expect(request, 'the raced account switch never issues a DELETE').not.toHaveBeenCalled()
  })

  it('an eligibility loss (the target gains a channel) also closes the stale ask', async () => {
    const { state, request, command, openAsk } = setup()
    const running = command.remove()
    state.categories.find(({ id }) => id === 'qa-empty')!.channels.push({ id: 'text-9', name: 'Новый', kind: 'TEXT', position: 0, admissionClosed: false })
    await nextTick()
    openAsk()
    await vi.waitFor(() => expect(command.confirming.value).toBe(false), { timeout: 1000, interval: 5 })
    await running
    expect(request, 'the eligibility loss never issues a DELETE').not.toHaveBeenCalled()
  })

  it('a superseded admission never cancels a later ask', async () => {
    const { state, request, confirmation, command, settleAsk, openAsk } = setup()
    const first = command.remove()
    state.selectedCategoryId = 'qa-other'
    settleAsk(true)
    await first
    expect(request, 'the stale confirm never issues a DELETE').not.toHaveBeenCalled()
    state.selectedCategoryId = 'qa-empty'
    const second = command.remove()
    openAsk()
    await nextTick(); await nextTick()
    expect(command.confirming.value, 'the later ask is never cancelled by a superseded admission').toBe(true)
    expect(confirmation.cancel(), 'the later ask cancels legitimately').toBe(true)
    await second
    expect(request, 'the later cancelled ask never issues a DELETE').not.toHaveBeenCalled()
  })
})