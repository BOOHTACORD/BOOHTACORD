import { ref } from 'vue'
import { expect, it, vi } from 'vitest'

const observe = vi.hoisted(() => ({ select: vi.fn(), stop: vi.fn(), fail: vi.fn(), timeoutFirstFrame: vi.fn() }))
vi.mock('../telemetry/observe_render/screen', () => ({ createViewObservation: () => observe }))

import { createScreenViewerControls } from './screen_viewer_controls'
import { ScreenViewerController, type ScreenViewerStream } from './screen_viewer_controller'

it.each([
  { automatic: true, failed: false, timedOut: true },
  { automatic: true, failed: true, timedOut: false },
  { automatic: false, failed: false, timedOut: false },
])('records a timeout only for automatic first-frame retry ($automatic, $failed)', ({ automatic, failed, timedOut }) => {
  vi.clearAllMocks()
  const track = { attach: vi.fn(), detach: vi.fn() }
  const stream: ScreenViewerStream = {
    id: 'screen', participantId: 'publisher', participantName: 'Publisher', hasAudio: false,
    video: { trackSid: 'TR_current', track, setSubscribed: vi.fn() },
  }
  const controller = new ScreenViewerController(() => [stream])
  const retry = vi.spyOn(controller, 'retry')
  const controls = createScreenViewerControls(
    { screenViewer: () => controller }, ref([]), ref<string | null>(null), ref<string | null>(null), ref(false),
  )
  controls.start()
  controls.select(stream.id, {} as HTMLVideoElement, null)
  if (failed) controller.markSubscriptionFailed('TR_current', stream.participantId)
  expect(controls.retry(automatic)).toBe(true)
  expect(observe.timeoutFirstFrame).toHaveBeenCalledTimes(timedOut ? 1 : 0)
  if (timedOut) {
    expect(observe.timeoutFirstFrame.mock.invocationCallOrder[0]).toBeLessThan(retry.mock.invocationCallOrder[0]!)
  }
  controls.stop()
})
