import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRenderer, ref } from 'vue'

import { clearDraftMemory, draftKey, loadDraft } from './draft_memory'
import { useSavedComposer } from './use_saved_composer'
import { useScopedSend } from './use_scoped_send'

// Run setup, synchronous watchers and unmount hooks without a browser DOM.
const renderer = createRenderer<object, object>({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  parentNode: () => null, nextSibling: () => null,
  patchProp() {}, insert() {}, remove() {}, setText() {}, setElementText() {},
})
const mounted = new Set<() => void>()
beforeEach(clearDraftMemory)
afterEach(() => { for (const close of mounted) close() })

describe.each(['CHANNEL', 'DIRECT_MESSAGE'] as const)('%s draft receipts', (kind) => {
  function mount(account = 'user') {
    const target = ref('A')
    const current = () => target.value
    let composer!: ReturnType<typeof useSavedComposer<{ id: string }, { id: string }>>
    const app = renderer.createApp({
      setup() {
        composer = useSavedComposer(account, kind, current)
        return () => null
      },
    })
    app.mount({})
    const close = () => { mounted.delete(close); app.unmount() }
    mounted.add(close)
    let finish!: (ok: boolean) => void
    const receipt = new Promise<boolean>((resolve) => { finish = resolve })
    const actions = useScopedSend(account, kind, current, composer, () => true, () => receipt, () => receipt)
    return { target, composer, actions, close, finish }
  }

  it('clears only the sent revision after returning to A before the receipt', async () => {
    const { composer, target, actions, finish } = mount()
    composer.draft.value = 'first'
    composer.replyTarget.value = { id: 'reply' }
    composer.attachments.value = [{ id: 'file' }]
    composer.mentionUserIds.value = ['peer']
    const pending = actions.send()
    target.value = 'B'
    composer.draft.value = 'other'
    target.value = 'A'
    expect(composer.draft.value).toBe('first')
    finish(true)
    await pending
    expect(composer.draft.value).toBe('')
    expect(composer.replyTarget.value).toBeNull()
    expect(composer.attachments.value).toEqual([])
    expect(composer.mentionUserIds.value).toEqual([])
    target.value = 'B'
    expect(composer.draft.value).toBe('other')
    expect(loadDraft(draftKey('user', kind, 'A'))).toBeNull()
  })

  it('clears the restored composer after remount during retry', async () => {
    const old = mount()
    old.composer.draft.value = 'first'
    const pending = old.actions.retry({ body: 'first', clientMessageId: 'message', attachments: [], mentionUserIds: [] })
    old.close()
    const active = mount()
    expect(active.composer.draft.value).toBe('first')
    old.finish(true)
    await pending
    expect(active.composer.draft.value).toBe('')
  })

  it.each(['edit', 'cancel', 'attachment', 'pending', 'failed'])('preserves a draft after %s', async mode => {
    const { composer, actions, finish } = mount()
    composer.draft.value = 'first'
    const pending = actions.send()
    if (mode === 'edit' || mode === 'cancel') {
      composer.draft.value = mode === 'edit' ? 'edited' : ''
      composer.draft.value = 'first'
    }
    if (mode === 'attachment') composer.attachments.value = [{ id: 'new' }]
    if (mode === 'pending') composer.attachmentPending.value = true
    finish(mode !== 'failed')
    await pending
    expect(composer.draft.value).toBe('first')
    if (mode === 'pending') expect(composer.attachmentPending.value).toBe(true)
    if (mode === 'attachment') expect(composer.attachments.value).toEqual([{ id: 'new' }])
  })

  it.each(['user', 'other'])('fences a late receipt after logout and login as %s', async account => {
    const old = mount()
    old.composer.draft.value = 'first'
    const pending = old.actions.send()
    clearDraftMemory()
    old.close()
    const active = mount(account)
    active.composer.draft.value = 'first'
    old.finish(true)
    await pending
    expect(active.composer.draft.value).toBe('first')
    expect(loadDraft(draftKey(account, kind, 'A'))?.body).toBe('first')
  })
})
