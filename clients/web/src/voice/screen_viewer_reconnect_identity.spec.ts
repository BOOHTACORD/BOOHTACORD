import { describe, expect, it } from 'vitest'

import { ScreenViewerController, type ScreenViewerStream } from './screen_viewer_controller'

import { sharedStream } from './screen_viewer_reconnect_fixture'

describe('screen viewer reconnect identity', () => {
  it('fails closed when the replacement publication carries a different track SID', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = []
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()
    expect(controller.selectedId).toBe(original.id)

    const reshared = sharedStream({ trackSid: 'TR_replaced' })
    streams = [reshared]
    controller.reconnected()

    expect(controller.selectedId).toBeNull()
    expect(controller.ended).toBe(true)
    expect(reshared.video.setSubscribed).not.toHaveBeenCalledWith(true)
    expect(reshared.video.track!.attach).not.toHaveBeenCalled()
  })

  it('fails closed when the publisher returns under a different owner lease', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = []
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()
    expect(controller.selectedId).toBe(original.id)

    const reissued = sharedStream({ ownerLeaseId: 'lease-2', participantId: 'voice-lease:lease-2' })
    streams = [reissued]
    controller.reconnected()

    expect(controller.selectedId).toBeNull()
    expect(controller.ended).toBe(true)
    expect(reissued.video.setSubscribed).not.toHaveBeenCalledWith(true)
    expect(reissued.video.track!.attach).not.toHaveBeenCalled()
  })
})
