import { expect, test } from '@playwright/test'

test('browser capture uses a safe RNNoise track and preserves mute', async ({ page }) => {
  await page.goto('/tests/audio/fixture.html')
  const result = await page.evaluate(async () => {
    const path = '/tests/audio/adapter_recapture_fixture.ts'
    return (await import(/* @vite-ignore */ path)).runAdapterRecapture()
  })
  if (result.events.filter((event: string) => event.startsWith('publish:')).length === 2) {
    expect(result.events).toEqual(['capture:true', 'publish:false', 'unpublish', 'capture:false', 'publish:false', 'unpublish'])
    expect(result.oldStopped).toBe(true)
  } else if (result.events[0] === 'capture:true') {
    expect(result.events).toEqual(['capture:true', 'publish:false', 'unpublish'])
  } else {
    expect(result.events).toEqual(['capture:false', 'capture:false', 'publish:false', 'unpublish'])
  }
  expect(result.active).toMatchObject({ requestedMode: 'rnnoise', effectiveMode: 'rnnoise', status: 'active' })
  expect(result.muted).toBe(true)
})

test('Auto preserves requested and effective mode through capture and mute', async ({ page, browserName }) => {
  await page.goto('/tests/audio/fixture.html')
  const result = await page.evaluate(async () => {
    const path = '/tests/audio/adapter_recapture_fixture.ts'
    return (await import(/* @vite-ignore */ path)).runAutoCapture()
  })
  if (browserName === 'chromium') expect(result.rejected).toBe(false)
  if (result.rejected) {
    expect(result.active).toMatchObject({ requestedMode: 'auto', effectiveMode: 'unknown', status: 'error' })
    expect(result.publications).toBe(0)
    expect(result.capturesStopped).toBe(true)
  } else {
    expect(result.active).toMatchObject({ requestedMode: 'auto', status: 'active' })
    expect(['rnnoise', 'deepfilter', 'browser']).toContain(result.active.effectiveMode)
    expect(result.publications).toBeGreaterThanOrEqual(1)
    expect(result.unmutedPublications).toBe(0)
    expect(result.overlap).toBe(false)
    expect(result.replacementsEnded).toBe(true)
    expect(result.liveBeforeDispose).toBe(1)
    expect(result.liveAfterDispose).toBe(0)
    expect(result.allCapturesEnded).toBe(true)
    expect(result.muted).toBe(true)
    expect(result.publishedMuted).toBe(true)
  }
})

test('Auto republishes only when browser suppression is confirmed after processor failure', async ({ page, browserName }) => {
  await page.goto('/tests/audio/fixture.html')
  const result = await page.evaluate(async () => {
    const path = '/tests/audio/adapter_recapture_fixture.ts'
    return (await import(/* @vite-ignore */ path)).runAutoCapture({ forceProcessorRecovery: true })
  })
  expect(result.rejected).toBe(false)
  expect(result.active).toMatchObject({ requestedMode: 'auto', effectiveMode: 'rnnoise', status: 'active' })
  expect(result.recovery).toMatchObject({
    triggered: true, triggerPublications: 1, processorCount: 1,
    activeProcessorMutedByAdapter: true, activeProcessorDestroyedByAdapter: true,
    preflightProbes: ['deepfilter', 'rnnoise'],
  })
  expect(result.replacementRequested).toBe(true)
  expect(result.replacementReported).toEqual(expect.any(Boolean))
  if (browserName === 'chromium') expect(result.replacementReported).toBe(true)
  const confirmed = result.replacementReported === true
  expect(result.recovered).toMatchObject({
    requestedMode: 'auto', fallbackReason: 'overload',
    effectiveMode: confirmed ? 'browser' : 'unknown',
    status: confirmed ? 'fallback' : 'error',
  })
  expect(result.publications).toBe(confirmed ? 2 : 1)
  expect(result.liveBeforeDispose).toBe(confirmed ? 1 : 0)
  expect(result.capturesSafe).toBe(true)
  expect(result.unmutedPublications).toBe(0)
  expect(result.overlap).toBe(false)
  expect(result.replacementsEnded).toBe(true)
  expect(result.liveAfterDispose).toBe(0)
  expect(result.allCapturesEnded).toBe(true)
  expect(result.muted).toBe(true)
  expect(result.publishedMuted).toBe(true)
})
