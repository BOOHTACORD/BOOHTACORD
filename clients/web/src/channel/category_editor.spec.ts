import { describe, expect, it, vi } from 'vitest'

import { createCategoryEditor } from './category_editor'
import type { TopologyCategory } from './topology_client'

const category = (id: string, name: string, position: number): TopologyCategory => ({ id, name, position, channels: [] })

describe('category editor', () => {
  it('preserves rename draft across a two-administrator revision conflict and retries with fresh revision', async () => {
    let revision = 7
    const categories = [category('cat-a', 'Старое', 0)]
    const changed = vi.fn()
    const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'cat-a', name: 'Новое', revision: 9 })))
    const editor = createCategoryEditor(() => ({ categories, revision, selectedCategoryId: 'cat-a' }), changed, request)
    editor.sync()
    editor.setRenameDraft('Новое')
    await expect(editor.rename()).resolves.toBe(false)
    expect(editor.renameDraft.value).toBe('Новое')
    expect(editor.conflict.value).toBe(true)
    expect(changed).toHaveBeenCalledTimes(1)
    await expect(editor.rename()).resolves.toBe(false)
    expect(request).toHaveBeenCalledTimes(1)
    revision = 8
    editor.sync()
    await expect(editor.rename()).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ name: 'Новое', expected_revision: 8 })
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it('moves the selected category by keyboard-safe adjacent steps using a complete order', async () => {
    const categories = [category('cat-c', 'C', 2), category('cat-a', 'A', 0), category('cat-b', 'B', 1)]
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ revision: 12 })))
    const editor = createCategoryEditor(() => ({ categories, revision: 11, selectedCategoryId: 'cat-b' }), vi.fn(), request)
    editor.sync()
    expect(editor.canMove(-1)).toBe(true)
    await expect(editor.move(-1)).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[0][1].body))).toEqual({ expected_revision: 11, ids: ['cat-b', 'cat-a', 'cat-c'] })
    expect(categories.map(({ id }) => id)).toEqual(['cat-c', 'cat-a', 'cat-b'])
  })

  it('disables boundary moves and rejects blank names without a request', async () => {
    const request = vi.fn()
    const editor = createCategoryEditor(() => ({ categories: [category('cat-a', 'A', 0)], revision: 5, selectedCategoryId: 'cat-a' }), vi.fn(), request)
    editor.sync()
    editor.setRenameDraft('  ')
    await expect(editor.rename()).resolves.toBe(false)
    expect(editor.error.value).toContain('название раздела')
    expect(editor.canMove(-1)).toBe(false)
    await expect(editor.move(-1)).resolves.toBe(false)
    expect(request).not.toHaveBeenCalled()
  })

  it('refreshes after a reorder conflict without changing the visible order', async () => {
    let revision = 4
    const categories = [category('cat-a', 'A', 0), category('cat-b', 'B', 1)]
    const changed = vi.fn()
    const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ revision: 6 })))
    const editor = createCategoryEditor(() => ({ categories, revision, selectedCategoryId: 'cat-b' }), changed, request)
    editor.sync()
    await expect(editor.move(-1)).resolves.toBe(false)
    expect(editor.conflict.value).toBe(true)
    expect(editor.canMove(-1)).toBe(false)
    expect(categories.map(({ id }) => id)).toEqual(['cat-a', 'cat-b'])
    expect(changed).toHaveBeenCalledTimes(1)
    revision = 5
    editor.sync()
    await expect(editor.move(-1)).resolves.toBe(true)
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({ expected_revision: 5, ids: ['cat-b', 'cat-a'] })
  })

  it('keeps the rename busy truth on the admitted PATCH only and clears it jointly', async () => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    const request = vi.fn().mockImplementation(() => held.then(() => new Response(JSON.stringify({ id: 'cat-a', name: 'Новое', revision: 9 }))))
    const editor = createCategoryEditor(() => ({ categories: [category('cat-a', 'Старое', 0)], revision: 7, selectedCategoryId: 'cat-a' }), vi.fn(), request)
    editor.sync()
    editor.setRenameDraft('   ')
    await expect(editor.rename()).resolves.toBe(false)
    expect(editor.renaming.value, 'an invalid draft never marks the rename busy').toBe(false)
    expect(editor.pending.value).toBe(false)
    expect(request).not.toHaveBeenCalled()
    editor.setRenameDraft('Новое')
    const running = editor.rename()
    expect(editor.renaming.value, 'the admitted PATCH owns the rename busy flag').toBe(true)
    expect(editor.pending.value, 'pending and renaming are set jointly').toBe(true)
    release()
    await expect(running).resolves.toBe(true)
    expect(editor.renaming.value, 'the finally clears the rename busy flag').toBe(false)
    expect(editor.pending.value).toBe(false)
  })

  it('leaves the rename busy flag false while a move is pending', async () => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    const request = vi.fn().mockImplementation(() => held.then(() => new Response(JSON.stringify({ revision: 12 }))))
    const editor = createCategoryEditor(() => ({ categories: [category('cat-a', 'A', 0), category('cat-b', 'B', 1)], revision: 11, selectedCategoryId: 'cat-b' }), vi.fn(), request)
    editor.sync()
    const running = editor.move(-1)
    expect(editor.pending.value).toBe(true)
    expect(editor.renaming.value, 'a move never marks the rename busy').toBe(false)
    release()
    await expect(running).resolves.toBe(true)
    expect(editor.renaming.value).toBe(false)
  })

  it('keeps the move busy truth on the admitted directed PUT only and clears it jointly', async () => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    const request = vi.fn().mockImplementation(() => held.then(() => new Response(JSON.stringify({ revision: 12 }))))
    const editor = createCategoryEditor(() => ({ categories: [category('cat-a', 'A', 0), category('cat-b', 'B', 1)], revision: 11, selectedCategoryId: 'cat-b' }), vi.fn(), request)
    const running = editor.move(-1)
    expect(editor.movingDirection.value, 'the admitted PUT owns the move busy direction').toBe(-1)
    expect(editor.pending.value, 'pending and movingDirection are set jointly').toBe(true)
    release()
    await expect(running).resolves.toBe(true)
    expect(editor.movingDirection.value, 'the finally clears the move busy direction').toBeNull()
  })
})
