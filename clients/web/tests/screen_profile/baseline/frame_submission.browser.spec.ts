import { expect, test } from '@playwright/test'
import { FrameSubmissionCounter, summarizePresentation } from './frame_submission'

const sample = (ms: number, count: number | null, revision = 1, visibilityState = 'visible', visibilityRevision = 0) => ({
  monotonicMs: ms,
  visibilityState,
  visibilityRevision,
  presentationTimestamps: [] as number[],
  frameSubmission: { monotonicMs: ms, count, revision },
})

test('one frame callback can account for multiple compositor submissions', () => {
  const end = { ...sample(1000, 100), presentationTimestamps: [500] }
  expect(summarizePresentation([sample(0, 40), end])).toMatchObject({
    frameCallbacks: 1,
    presentedFrameCallbackP05Fps: 1,
    compositorSubmissionP05Fps: 60,
    compositorSubmissionMedianFps: 60,
    compositorSubmissionWindows: 1,
  })
})

test('submission FPS excludes missing, hidden, and reset windows and retains a known stall', () => {
  const start = sample(0, 20)
  for (const end of [sample(1000, null), sample(1000, 60, 2), sample(1000, 7),
    sample(1000, 50, 1, 'hidden'), sample(1000, 50, 1, 'visible', 1)]) {
    expect(summarizePresentation([start, end])).toMatchObject({
      compositorSubmissionP05Fps: null,
      compositorSubmissionWindows: 0,
    })
  }
  expect(summarizePresentation([start, sample(1000, 20), sample(2000, 50)])).toMatchObject({
    compositorSubmissionP05Fps: 0,
    compositorSubmissionMedianFps: 15,
    compositorSubmissionWindows: 2,
  })
})

test('resets between samples invalidate continuity even when the counter later reaches a higher value', () => {
  const counter = new FrameSubmissionCounter()
  counter.observe(100)
  const first = counter.snapshot()
  counter.observe(3)
  counter.observe(140)
  expect(counter.snapshot().count).toBe(140)
  expect(counter.snapshot().revision).not.toBe(first.revision)
  const beforeGap = counter.snapshot()
  counter.observe(undefined)
  counter.observe(150)
  expect(counter.snapshot().revision).not.toBe(beforeGap.revision)
})
