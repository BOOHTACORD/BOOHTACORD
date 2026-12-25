// The workspace owner holds the audio refresh control busy for its whole pipeline
// (clients/web/src/workspace/audio_device_refresh.ts raises pending before the first await and
// covers input preflight, catalogue scan and reconcile). While busy, the shared ActionButton
// marks the idle label aria-hidden, so the idle CTA accessible name resolves to zero elements
// until the pipeline settles. Acceptance checks that assert the idle CTA must synchronize on
// the rendered busy gate first, bounded, instead of racing that legitimate window.

export const DEVICE_REFRESH_BUSY_GATE = '.audio-device-refresh[aria-busy="true"]'

// Bounded condition wait: resolves when the busy gate leaves the DOM; a stuck pipeline rejects
// on timeout so the scenario fails by name instead of settling silently.
export async function awaitDeviceRefreshIdle(page, timeout = 15000) {
  await page.locator(DEVICE_REFRESH_BUSY_GATE).waitFor({ state: 'detached', timeout })
}

// Failure diagnostic: bounded counts of rendered static stage markers only, never payloads,
// tokens, device labels or usernames. input-switching above zero isolates the input preflight
// (setInputDevice) stage; busy alone leaves the session fetch, catalogue scan or reconcile.
export async function deviceRefreshGateStage(page) {
  const busy = await page.locator(DEVICE_REFRESH_BUSY_GATE).count()
  const inputSwitching = await page.getByRole('status').filter({ hasText: 'Переключаем микрофон' }).count()
  const catalogueError = await page.locator('.state-error[role="alert"]').count()
  return `busy=${busy} input-switching=${inputSwitching} catalogue-error=${catalogueError}`
}