import { createPinia, setActivePinia } from 'pinia'
import { shallowReactive } from 'vue'
import { expect, it, vi } from 'vitest'
import type { RealtimeEvent } from '../realtime/realtime_client'
import { screenPreviewCardVisibility } from '../voice/screen_preview/visibility'
import { createWorkspaceRealtime } from './workspace_realtime'

it('drops active preview reads and scheduled polls when the voice room changes', async () => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  const lease = '11111111-1111-4111-8111-111111111111'
  const other = '22222222-2222-4222-8222-222222222222'
  const generation = '33333333-3333-4333-8333-333333333333'
  const room = () => ({ applyScreenPreview: vi.fn(), clearScreenPreview: vi.fn() })
  const voice = shallowReactive({ active: { leaseId: 'local', room: room() } })
  let deliver!: (event: RealtimeEvent) => Promise<void>
  const realtime = { connect: vi.fn(handler => { deliver = handler }), disconnect: vi.fn() }
  const visible = vi.spyOn(screenPreviewCardVisibility, 'isVisible').mockReturnValue(true)
  let finish!: (response: Response) => void
  const jpeg = () => new Response(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9), {
    headers: { 'content-type': 'image/jpeg', 'X-Screen-Preview-Revision': '1' },
  })
  const request = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockImplementation(async () => jpeg())
  vi.stubGlobal('fetch', request)
  const stores = { topology: {}, directMessages: {}, messages: {} }
  const workspace = createWorkspaceRealtime(stores as never, realtime as never,
    { acceptRealtimeEvent: () => false } as never, voice as never, 'viewer', vi.fn())
  const update = (leaseId: string) => deliver({
    kind: 'screen_preview.updated', eventId: 'event', occurredAt: '2026-11-13T00:00:00Z',
    payload: { lease_id: leaseId, generation_id: generation, revision: 1 },
  })
  try {
    workspace.start()
    await update(lease)
    await update(other)
    await vi.advanceTimersByTimeAsync(0)
    expect(voice.active.room.applyScreenPreview).toHaveBeenCalledOnce()
    voice.active = { leaseId: 'another', room: room() }
    finish(jpeg())
    await vi.advanceTimersByTimeAsync(30_000)
    expect(voice.active.room.applyScreenPreview).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(2)
    await update(other)
    await vi.advanceTimersByTimeAsync(0)
    expect(voice.active.room.applyScreenPreview).toHaveBeenCalledOnce()
  } finally {
    workspace.stop()
    visible.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
