import { describe, expect, it } from 'vitest'

import { ScreenViewerController, type ScreenViewerStream } from './screen_viewer_controller'

import { sharedStream } from './screen_viewer_reconnect_fixture'

describe('screen viewer reconnect cancellation', () => {
  it('cancels the retained intent when the user clears the selection during reconnect', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = []
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()
    controller.clear()

    expect(controller.selectedId).toBeNull()
    const replacement = sharedStream()
    streams = [replacement]
    controller.reconnected()

    expect(controller.selectedId).toBeNull()
    expect(controller.ended).toBe(false)
    expect(replacement.video.setSubscribed).not.toHaveBeenCalledWith(true)
  })

  it('cancels the retained intent when the user switches the selection during reconnect', async () => {
    const original = sharedStream()
    const other = sharedStream({ accountId: '99999999-9999-4999-8999-999999999999', ownerLeaseId: 'lease-9', participantId: 'voice-lease:lease-9' })
    let streams: ScreenViewerStream[] = [original, other]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = [other]
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()
    expect(controller.selectedId).toBe(original.id)

    controller.select(other.id, {} as HTMLVideoElement, {} as HTMLAudioElement)
    controller.reconnected()

    expect(controller.selectedId).toBe(other.id)
    const replacement = sharedStream()
    streams = [other, replacement]
    controller.reconnected()

    expect(controller.selectedId).toBe(other.id)
    expect(replacement.video.setSubscribed).not.toHaveBeenCalledWith(true)
    expect(replacement.video.track!.attach).not.toHaveBeenCalled()
  })

  it('cancels the retained intent when the user stops the viewer during reconnect', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = []
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()
    controller.stop()

    const replacement = sharedStream()
    streams = [replacement]
    controller.reconnected()

    expect(controller.selectedId).toBeNull()
    expect(replacement.video.setSubscribed).not.toHaveBeenCalledWith(true)
  })
})
