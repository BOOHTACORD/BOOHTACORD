import { expect, it, vi } from 'vitest'

import { bindLiveKitScreenPreview } from './capture'

it('cancels an unpublished screen preview before deferred capture starts', async () => {
  const lease = '11111111-1111-4111-8111-111111111111'
  const generation = '22222222-2222-4222-8222-222222222222'
  const listeners = new Map<string, (publication?: unknown) => void>()
  const request = vi.fn(async (_url: string, init: RequestInit) => init.method === 'POST'
    ? Response.json({ schema_version: 1, generation_id: generation })
    : new Response(null, { status: 204 }))
  const video = {
    readyState: 0, videoWidth: 0, videoHeight: 0,
    play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(),
  }
  vi.stubGlobal('document', { createElement: vi.fn(() => video) })
  vi.stubGlobal('fetch', request)
  const room = {
    on: vi.fn((event: string, listener: (publication?: unknown) => void) => listeners.set(event, listener)),
    localParticipant: {
      identity: 'local-lease', metadata: '',
      getTrackPublication: vi.fn().mockReturnValue(undefined),
    },
    remoteParticipants: new Map(),
  }
  const preview = bindLiveKitScreenPreview(room, { viewer: { setThumbnail: vi.fn(), removeThumbnail: vi.fn() } }, {
    trackPublished: 'published', trackUnpublished: 'unpublished', disconnected: 'disconnected',
  }, 'screen')

  try {
    await preview.bindLease(lease)
    const old = { source: 'screen', videoTrack: { attach: vi.fn(), detach: vi.fn() } }
    listeners.get('published')!(old)
    listeners.get('unpublished')!(old)
    await Promise.resolve()
    await Promise.resolve()
    expect(old.videoTrack.attach).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()

    const next = { source: 'screen', videoTrack: { attach: vi.fn(), detach: vi.fn() } }
    listeners.get('published')!(next)
    await vi.waitFor(() => expect(next.videoTrack.attach).toHaveBeenCalledOnce())
    expect(request.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
  } finally {
    await preview.stop()
    vi.unstubAllGlobals()
  }
})
