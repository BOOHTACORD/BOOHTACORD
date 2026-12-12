import { describe, expect, it, vi } from 'vitest'
import { ScreenViewerController, type ScreenViewerStream } from './screen_viewer_controller'

function setup() {
  const screen: ScreenViewerStream = {
    accountId: '11111111-1111-4111-8111-111111111111',
    participantId: 'voice-lease:lease-1', ownerLeaseId: 'lease-1',
    participantName: 'Alice', id: 'voice-lease:lease-1:screen', hasAudio: false,
    video: { trackSid: 'TR_owner', setSubscribed: vi.fn(), track: { attach: vi.fn(), detach: vi.fn() } },
  }
  const streams = [screen]
  const viewer = new ScreenViewerController(() => streams)
  viewer.select(screen.id, {} as HTMLVideoElement, null)
  streams.pop()
  viewer.reconcile()
  return { screen, streams, viewer }
}

describe('screen viewer recovery with retained publication objects', () => {
  it('restores the suspended subscription exactly once when the same object returns before Reconnected', () => {
    const { screen, streams, viewer } = setup()
    viewer.reconnecting()
    expect(screen.video.setSubscribed).toHaveBeenLastCalledWith(false)
    streams.push(screen)
    viewer.reconcile()
    const attachedWhileSuspended = vi.mocked(screen.video.track!.attach).mock.calls.length
    viewer.reconnected()
    viewer.reconnected()
    expect(viewer.selectedId).toBe(screen.id)
    expect(vi.mocked(screen.video.setSubscribed!).mock.calls).toEqual([[true], [false], [true]])
    expect(attachedWhileSuspended).toBe(1)
    expect(screen.video.track!.attach).toHaveBeenCalledTimes(2)
  })

  it('does not resubscribe after a same-turn refresh without a full reconnect', async () => {
    const { screen, streams, viewer } = setup()
    streams.push(screen)
    viewer.reconcile()
    await Promise.resolve()
    expect(viewer.selectedId).toBe(screen.id)
    expect(screen.video.setSubscribed).toHaveBeenCalledTimes(1)
    expect(screen.video.track!.attach).toHaveBeenCalledTimes(1)
  })
  it('uses the latest element while the same held screen is selected again', () => {
    const { screen, streams, viewer } = setup()
    viewer.reconnecting()
    streams.push(screen)
    const nextVideo = {} as HTMLVideoElement
    viewer.rebindElements({} as HTMLVideoElement, null)
    viewer.select(screen.id, nextVideo, null)
    expect(screen.video.track!.attach).toHaveBeenCalledTimes(1)
    viewer.reconnected()
    expect(screen.video.track!.attach).toHaveBeenLastCalledWith(nextVideo)
    expect(screen.video.setSubscribed).toHaveBeenLastCalledWith(true)
  })

  it('preserves a held selection if an invalid selection is rejected', () => {
    const { screen, streams, viewer } = setup()
    viewer.reconnecting()
    expect(() => viewer.select('missing', null, null)).toThrow()
    streams.push(screen)
    viewer.reconnected()
    expect(screen.video.setSubscribed).toHaveBeenLastCalledWith(true)
  })
})
