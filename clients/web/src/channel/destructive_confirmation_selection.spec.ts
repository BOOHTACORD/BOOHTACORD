import { describe, expect, it, vi } from 'vitest'

import { createTextArchiveEditor } from './text_archive_editor'
import { createVoiceCloseEditor } from './voice_close_editor'
import type { TopologyCategory } from './topology_client'

// The destructive confirmation target contract (issue #952 packet-3e8): the selected channel is part
// of the confirmed target, so a selection-only change during the prompt invalidates stillCurrent and
// the mutation never leaves the owner — the archive/voice owners watch the selection explicitly and
// cancel the shared dialog, while a stable selection keeps the confirmed mutation proceeding.

const categories: TopologyCategory[] = [{ id: 'cat-1', name: 'Игры', position: 0, channels: [
  { id: 'text-1', name: 'Общий', kind: 'TEXT', position: 0, admissionClosed: false },
  { id: 'voice-1', name: 'Команда', kind: 'VOICE', position: 1, admissionClosed: false },
] }]

describe('destructive confirmation target selection', () => {
  it('invalidates a TEXT archive when the selected channel changes during the prompt', async () => {
    let selectedChannelId = 'text-1'
    const request = vi.fn()
    const editor = createTextArchiveEditor(() => ({ categories, revision: 7, selectedChannelId }),
      vi.fn(), vi.fn(), async (_message, stillCurrent) => {
        selectedChannelId = 'voice-1'
        expect(stillCurrent()).toBe(false)
        return true
      }, request)
    await expect(editor.archive()).resolves.toBe(false)
    expect(request, 'the switched selection never issues the archive DELETE').not.toHaveBeenCalled()
  })

  it('invalidates a VOICE close when the selected channel changes during the prompt', async () => {
    let selectedChannelId = 'voice-1'
    const request = vi.fn()
    const editor = createVoiceCloseEditor(() => ({ categories, revision: 7, selectedChannelId }),
      vi.fn(), async (_message, stillCurrent) => {
        selectedChannelId = 'text-1'
        expect(stillCurrent()).toBe(false)
        return true
      }, request)
    await expect(editor.close()).resolves.toBe(false)
    expect(request, 'the switched selection never issues the close-admission POST').not.toHaveBeenCalled()
  })

  it('keeps a stable selection current so the confirmed mutation still proceeds', async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'text-1', revision: 8 })))
    const editor = createTextArchiveEditor(() => ({ categories, revision: 7, selectedChannelId: 'text-1' }),
      vi.fn(), vi.fn(), async (_message, stillCurrent) => {
        expect(stillCurrent()).toBe(true)
        return true
      }, request)
    await expect(editor.archive()).resolves.toBe(true)
    expect(request).toHaveBeenCalledTimes(1)
  })
})