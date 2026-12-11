import { describe, expect, it } from 'vitest'

import { ScreenViewerController, type ScreenViewerStream } from './screen_viewer_controller'

import { sharedStream } from './screen_viewer_reconnect_fixture'

describe('screen viewer reconnect retention', () => {
  it('retains the selected screen across one bounded full reconnect and rebinds the replacement exactly once', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    const video = {} as HTMLVideoElement
    const audio = {} as HTMLAudioElement
    controller.select(original.id, video, audio)
    const operation = controller.operationGeneration

    // LiveKit 2.22.3 removes the publisher before RoomEvent.Reconnecting in one dispatch turn.
    streams = []
    controller.reconcile()
    controller.reconcile()
    controller.reconnecting()
    await Promise.resolve()

    expect(controller.selectedId).toBe(original.id)
    expect(controller.ended).toBe(false)
    expect(original.video.setSubscribed).toHaveBeenLastCalledWith(false)
    expect(original.video.track!.detach).toHaveBeenCalledWith(video)

    // After Reconnected the SDK rebuilds participant wrappers and publication objects
    // with the same owner lease and track SID.
    const replacement = sharedStream()
    expect(replacement.video).not.toBe(original.video)
    streams = [replacement]
    controller.reconnected()

    expect(controller.selectedId).toBe(original.id)
    expect(controller.ended).toBe(false)
    expect(controller.operationGeneration).toBe(operation + 1)
    expect(replacement.video.setSubscribed).toHaveBeenCalledTimes(1)
    expect(replacement.video.setSubscribed).toHaveBeenLastCalledWith(true)
    expect(replacement.video.track!.attach).toHaveBeenCalledWith(video)
    expect(replacement.video.track!.attach).toHaveBeenCalledTimes(1)

    controller.reconcile()
    expect(replacement.video.setSubscribed).toHaveBeenCalledTimes(1)
    expect(replacement.video.track!.attach).toHaveBeenCalledTimes(1)
  })

  it('still terminates the viewer on an ordinary remote stop with no reconnect indication', async () => {
    const original = sharedStream()
    let streams: ScreenViewerStream[] = [original]
    const controller = new ScreenViewerController(() => streams)
    controller.select(original.id, {} as HTMLVideoElement, {} as HTMLAudioElement)

    streams = []
    controller.reconcile()
    await Promise.resolve()

    expect(controller.selectedId).toBeNull()
    expect(controller.ended).toBe(true)
    expect(original.video.setSubscribed).toHaveBeenLastCalledWith(false)

    const late = sharedStream()
    streams = [late]
    controller.reconcile()
    expect(controller.selectedId).toBeNull()
    expect(late.video.setSubscribed).not.toHaveBeenCalledWith(true)
  })
})
